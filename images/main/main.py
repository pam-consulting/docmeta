from autonomy import Agent, HttpServer, Model, Node, NodeDep, Tool
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from datetime import datetime, UTC
from asyncio import create_task
import json
import hashlib
import mimetypes

app = FastAPI(title="Document Metadata Extraction API")

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory storage for extracted metadata (in production, use a database)
document_store: Dict[str, Dict[str, Any]] = {}

# Veeva DMS mock storage (simulates Veeva Vault)
veeva_vault: Dict[str, Dict[str, Any]] = {}


class DocumentMetadata(BaseModel):
    document_id: str
    filename: str
    file_size: int
    file_type: str
    author: Optional[str] = None
    creation_date: Optional[str] = None
    modification_date: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    keywords: Optional[List[str]] = None
    version: str = "1.0"
    extracted_at: str
    status: str = "pending"


class VeevaDocument(BaseModel):
    vault_id: str
    document_id: str
    name: str
    type: str
    lifecycle_state: str
    version: str
    properties: Dict[str, Any]
    created_date: str
    modified_date: str


def calculate_file_hash(content: bytes) -> str:
    """Calculate SHA-256 hash of file content."""
    return hashlib.sha256(content).hexdigest()


def extract_basic_metadata(filename: str, content: bytes) -> Dict[str, Any]:
    """Extract basic metadata from file."""
    file_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"

    return {
        "filename": filename,
        "file_size": len(content),
        "file_type": file_type,
        "file_hash": calculate_file_hash(content),
        "extracted_at": datetime.now(UTC).isoformat()
    }


# Tool functions for the AI agent
def get_document_metadata(document_id: str) -> str:
    """
    Retrieve metadata for a specific document from the store.

    Args:
        document_id: The unique identifier of the document
    """
    if document_id in document_store:
        return json.dumps(document_store[document_id], indent=2)
    return f"Document with ID {document_id} not found"


def list_all_documents() -> str:
    """
    List all documents in the metadata store with their basic info.
    """
    if not document_store:
        return "No documents found in the store"

    docs = []
    for doc_id, meta in document_store.items():
        docs.append({
            "document_id": doc_id,
            "filename": meta.get("filename"),
            "status": meta.get("status"),
            "extracted_at": meta.get("extracted_at")
        })
    return json.dumps(docs, indent=2)


def update_document_metadata(document_id: str, field: str, value: str) -> str:
    """
    Update a specific metadata field for a document.

    Args:
        document_id: The unique identifier of the document
        field: The metadata field to update (e.g., author, title, description)
        value: The new value for the field
    """
    if document_id not in document_store:
        return f"Document with ID {document_id} not found"

    allowed_fields = ["author", "title", "description", "keywords", "creation_date", "modification_date"]
    if field not in allowed_fields:
        return f"Field '{field}' is not allowed. Allowed fields: {allowed_fields}"

    if field == "keywords":
        document_store[document_id][field] = [k.strip() for k in value.split(",")]
    else:
        document_store[document_id][field] = value

    document_store[document_id]["modification_date"] = datetime.now(UTC).isoformat()
    return f"Successfully updated {field} for document {document_id}"


def load_to_veeva(document_id: str) -> str:
    """
    Load document metadata to Veeva Vault DMS.

    Args:
        document_id: The unique identifier of the document to load to Veeva
    """
    if document_id not in document_store:
        return f"Document with ID {document_id} not found"

    meta = document_store[document_id]

    # Generate Veeva Vault ID
    vault_id = f"VV-{datetime.now(UTC).strftime('%Y%m%d')}-{document_id[:8].upper()}"

    # Create Veeva document structure
    veeva_doc = {
        "vault_id": vault_id,
        "document_id": document_id,
        "name": meta.get("title") or meta.get("filename"),
        "type": determine_veeva_doc_type(meta.get("file_type", "")),
        "lifecycle_state": "Draft",
        "version": meta.get("version", "1.0"),
        "properties": {
            "author__c": meta.get("author"),
            "description__c": meta.get("description"),
            "keywords__c": meta.get("keywords"),
            "original_filename__c": meta.get("filename"),
            "file_size__c": meta.get("file_size"),
            "content_hash__c": meta.get("file_hash"),
            "source_system__c": "DocMeta AI Extractor"
        },
        "created_date": meta.get("creation_date") or datetime.now(UTC).isoformat(),
        "modified_date": datetime.now(UTC).isoformat()
    }

    # Store in Veeva vault
    veeva_vault[vault_id] = veeva_doc

    # Update document status
    document_store[document_id]["status"] = "loaded_to_veeva"
    document_store[document_id]["veeva_vault_id"] = vault_id

    return f"Successfully loaded document to Veeva Vault with ID: {vault_id}"


def determine_veeva_doc_type(file_type: str) -> str:
    """Determine Veeva document type based on file type."""
    type_mapping = {
        "application/pdf": "PDF Document",
        "application/msword": "Word Document",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word Document",
        "application/vnd.ms-excel": "Excel Spreadsheet",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel Spreadsheet",
        "application/vnd.ms-powerpoint": "PowerPoint Presentation",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint Presentation",
        "text/plain": "Text Document",
        "image/jpeg": "Image",
        "image/png": "Image",
        "image/gif": "Image"
    }
    return type_mapping.get(file_type, "General Document")


def get_veeva_documents() -> str:
    """
    List all documents loaded into Veeva Vault.
    """
    if not veeva_vault:
        return "No documents found in Veeva Vault"

    docs = []
    for vault_id, doc in veeva_vault.items():
        docs.append({
            "vault_id": vault_id,
            "name": doc.get("name"),
            "type": doc.get("type"),
            "lifecycle_state": doc.get("lifecycle_state"),
            "version": doc.get("version")
        })
    return json.dumps(docs, indent=2)


def analyze_document_content(document_id: str, content_preview: str) -> str:
    """
    Analyze document content to extract additional metadata.

    Args:
        document_id: The unique identifier of the document
        content_preview: A preview of the document content for analysis
    """
    return f"""
    Please analyze the following content preview for document {document_id}:

    Content Preview:
    {content_preview[:1000]}

    Extract the following information if present:
    - Document title
    - Author name
    - Creation/publication date
    - Key topics/keywords
    - Document purpose/description
    """


# FastAPI Endpoints
@app.post("/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    author: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
    description: Optional[str] = Form(None)
):
    """Upload a document for metadata extraction."""
    content = await file.read()

    # Generate document ID
    doc_id = calculate_file_hash(content)[:16]

    # Extract basic metadata
    basic_meta = extract_basic_metadata(file.filename, content)

    # Store metadata
    document_store[doc_id] = {
        "document_id": doc_id,
        **basic_meta,
        "author": author,
        "title": title or file.filename,
        "description": description,
        "keywords": [],
        "version": "1.0",
        "status": "uploaded",
        "content_preview": content[:2000].decode("utf-8", errors="ignore") if len(content) > 0 else ""
    }

    return {
        "message": "Document uploaded successfully",
        "document_id": doc_id,
        "filename": file.filename,
        "file_size": len(content)
    }


@app.get("/documents")
async def get_documents():
    """Get all documents in the store."""
    return list(document_store.values())


@app.get("/documents/{document_id}")
async def get_document(document_id: str):
    """Get a specific document's metadata."""
    if document_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    return document_store[document_id]


@app.post("/documents/{document_id}/extract")
async def trigger_extraction(document_id: str, node: NodeDep):
    """Trigger AI-based metadata extraction for a document."""
    if document_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")

    doc = document_store[document_id]
    agent = None

    try:
        # Start an extraction agent
        agent = await Agent.start(
            node=node,
            name=f"extractor_{document_id}",
            instructions="""You are an AI agent specialized in extracting metadata from documents.

Your primary responsibilities:
1. Analyze document content to identify key metadata
2. Extract author information, titles, dates, and keywords
3. Update document metadata in the system
4. Provide clear summaries of extracted information

When analyzing a document:
- Look for author names in headers, footers, or content
- Identify the document title from headings or filename
- Extract keywords based on content topics
- Note any dates mentioned (creation, publication, revision)

Use the available tools to:
- Get document metadata: get_document_metadata
- Update metadata fields: update_document_metadata
- List all documents: list_all_documents

Always provide a clear summary of what metadata was found and updated.""",
            model=Model("claude-sonnet-4-v1"),
            tools=[
                Tool(get_document_metadata),
                Tool(update_document_metadata),
                Tool(list_all_documents),
                Tool(analyze_document_content)
            ]
        )

        response = await agent.send(
            f"""Please analyze and extract metadata for document {document_id}.

            Current known information:
            - Filename: {doc.get('filename')}
            - File type: {doc.get('file_type')}
            - File size: {doc.get('file_size')} bytes

            Content preview:
            {doc.get('content_preview', 'No content preview available')[:500]}

            Please:
            1. Analyze the content to identify author, title, and keywords
            2. Update the document metadata with your findings
            3. Provide a summary of what was extracted
            """,
            timeout=120
        )

        # Update status
        document_store[document_id]["status"] = "extracted"

        # Safely extract response text
        agent_response = "No response"
        if response:
            try:
                last_message = response[-1]
                if hasattr(last_message, 'content'):
                    if hasattr(last_message.content, 'text'):
                        agent_response = last_message.content.text
                    elif isinstance(last_message.content, str):
                        agent_response = last_message.content
                    else:
                        agent_response = str(last_message.content)
                else:
                    agent_response = str(last_message)
            except Exception as e:
                agent_response = f"Response received but could not parse: {str(e)}"

        return {
            "message": "Extraction completed",
            "document_id": document_id,
            "agent_response": agent_response
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Extraction failed: {str(e)}")
    finally:
        if agent:
            create_task(Agent.stop(node, agent.name))


@app.post("/documents/{document_id}/load-to-veeva")
async def load_document_to_veeva(document_id: str, node: NodeDep):
    """Load a document to Veeva Vault using the AI agent."""
    if document_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")

    agent = None

    try:
        # Start a loader agent
        agent = await Agent.start(
            node=node,
            name=f"loader_{document_id}",
            instructions="""You are an AI agent specialized in loading documents to Veeva Vault DMS.

Your primary responsibilities:
1. Validate document metadata completeness
2. Load documents to Veeva Vault
3. Track document status in the Vault
4. Report on loading success/failures

Before loading to Veeva:
- Check that essential metadata exists (title, author if available)
- Verify the document hasn't already been loaded
- Note any missing recommended fields

Use the available tools to:
- Get document metadata: get_document_metadata
- Load to Veeva: load_to_veeva
- List Veeva documents: get_veeva_documents
- List all documents: list_all_documents

Veeva Vault is a regulated content management system used in life sciences.
Ensure metadata accuracy and completeness before loading.""",
            model=Model("claude-sonnet-4-v1"),
            tools=[
                Tool(get_document_metadata),
                Tool(load_to_veeva),
                Tool(get_veeva_documents),
                Tool(list_all_documents),
                Tool(update_document_metadata)
            ]
        )

        response = await agent.send(
            f"""Please load document {document_id} to Veeva Vault.

            First, review the document metadata to ensure it's complete.
            Then proceed with loading to Veeva.

            If any critical metadata is missing (author, title), please note it in your response.
            """,
            timeout=60
        )

        # Safely extract response text
        agent_response = "No response"
        if response:
            try:
                last_message = response[-1]
                if hasattr(last_message, 'content'):
                    if hasattr(last_message.content, 'text'):
                        agent_response = last_message.content.text
                    elif isinstance(last_message.content, str):
                        agent_response = last_message.content
                    else:
                        agent_response = str(last_message.content)
                else:
                    agent_response = str(last_message)
            except Exception as e:
                agent_response = f"Response received but could not parse: {str(e)}"

        return {
            "message": "Veeva loading completed",
            "document_id": document_id,
            "agent_response": agent_response
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Veeva loading failed: {str(e)}")
    finally:
        if agent:
            create_task(Agent.stop(node, agent.name))


@app.get("/veeva/documents")
async def get_veeva_docs():
    """Get all documents in Veeva Vault."""
    return list(veeva_vault.values())


@app.get("/veeva/documents/{vault_id}")
async def get_veeva_doc(vault_id: str):
    """Get a specific Veeva document."""
    if vault_id not in veeva_vault:
        raise HTTPException(status_code=404, detail="Veeva document not found")
    return veeva_vault[vault_id]


@app.delete("/documents/{document_id}")
async def delete_document(document_id: str):
    """Delete a document from the store."""
    if document_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    del document_store[document_id]
    return {"message": f"Document {document_id} deleted successfully"}


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "healthy", "timestamp": datetime.now(UTC).isoformat()}


# Start the node with FastAPI app
Node.start(http_server=HttpServer(app=app, listen_address="0.0.0.0:9000"))
