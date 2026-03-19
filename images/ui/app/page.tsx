"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { 
  Upload, 
  FileText, 
  Database, 
  RefreshCw, 
  Sparkles, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  Trash2,
  Send,
  Bot
} from "lucide-react";

interface Document {
  document_id: string;
  filename: string;
  file_size: number;
  file_type: string;
  author?: string;
  title?: string;
  description?: string;
  keywords?: string[];
  status: string;
  extracted_at: string;
  veeva_vault_id?: string;
}

interface VeevaDocument {
  vault_id: string;
  name: string;
  type: string;
  lifecycle_state: string;
  version: string;
}

interface Message {
  role: "user" | "assistant";
  content: string;
}

export default function Home() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [veevaDocuments, setVeevaDocuments] = useState<VeevaDocument[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [processing, setProcessing] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"documents" | "veeva" | "chat">("documents");
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  const fetchDocuments = useCallback(async () => {
    try {
      const res = await fetch("/api/documents");
      const data = await res.json();
      setDocuments(data);
    } catch (error) {
      console.error("Failed to fetch documents:", error);
    }
  }, []);

  const fetchVeevaDocuments = useCallback(async () => {
    try {
      const res = await fetch("/api/veeva/documents");
      const data = await res.json();
      setVeevaDocuments(data);
    } catch (error) {
      console.error("Failed to fetch Veeva documents:", error);
    }
  }, []);

  useEffect(() => {
    fetchDocuments();
    fetchVeevaDocuments();
  }, [fetchDocuments, fetchVeevaDocuments]);

  const handleFileUpload = async () => {
    if (!selectedFile) return;
    
    setUploading(true);
    const formData = new FormData();
    formData.append("file", selectedFile);
    
    try {
      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (data.document_id) {
        await fetchDocuments();
        setSelectedFile(null);
      }
    } catch (error) {
      console.error("Upload failed:", error);
    } finally {
      setUploading(false);
    }
  };

  const handleExtract = async (documentId: string) => {
    setProcessing(documentId);
    try {
      await fetch(`/api/documents/${documentId}/extract`, {
        method: "POST",
      });
      await fetchDocuments();
    } catch (error) {
      console.error("Extraction failed:", error);
    } finally {
      setProcessing(null);
    }
  };

  const handleLoadToVeeva = async (documentId: string) => {
    setProcessing(documentId);
    try {
      await fetch(`/api/documents/${documentId}/load-to-veeva`, {
        method: "POST",
      });
      await fetchDocuments();
      await fetchVeevaDocuments();
    } catch (error) {
      console.error("Veeva load failed:", error);
    } finally {
      setProcessing(null);
    }
  };

  const handleDelete = async (documentId: string) => {
    try {
      await fetch(`/api/documents/${documentId}`, {
        method: "DELETE",
      });
      await fetchDocuments();
    } catch (error) {
      console.error("Delete failed:", error);
    }
  };

  const handleChat = async () => {
    if (!chatInput.trim()) return;
    
    const userMessage = chatInput;
    setMessages(prev => [...prev, { role: "user", content: userMessage }]);
    setChatInput("");
    setChatLoading(true);
    
    try {
      const res = await fetch("/api/agents/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: userMessage }),
      });
      const data = await res.json();
      const assistantMessage = data[data.length - 1]?.content?.text || "No response";
      setMessages(prev => [...prev, { role: "assistant", content: assistantMessage }]);
    } catch (error) {
      console.error("Chat failed:", error);
      setMessages(prev => [...prev, { role: "assistant", content: "Sorry, I encountered an error." }]);
    } finally {
      setChatLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "uploaded":
        return <Badge variant="secondary"><Clock className="w-3 h-3 mr-1" />Uploaded</Badge>;
      case "extracted":
        return <Badge variant="success"><CheckCircle2 className="w-3 h-3 mr-1" />Extracted</Badge>;
      case "loaded_to_veeva":
        return <Badge variant="default"><Database className="w-3 h-3 mr-1" />In Veeva</Badge>;
      default:
        return <Badge variant="outline"><AlertCircle className="w-3 h-3 mr-1" />{status}</Badge>;
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100">
      {/* Header */}
      <header className="bg-white border-b shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-primary rounded-lg p-2">
                <FileText className="h-6 w-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">DocMeta</h1>
                <p className="text-sm text-muted-foreground">AI-Powered Document Metadata Extraction</p>
              </div>
            </div>
            <Button variant="outline" onClick={() => { fetchDocuments(); fetchVeevaDocuments(); }}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Upload Section */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Upload Document
            </CardTitle>
            <CardDescription>
              Upload a document to extract metadata using AI agents
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 items-center">
              <Input
                type="file"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="flex-1"
              />
              <Button 
                onClick={handleFileUpload} 
                disabled={!selectedFile || uploading}
              >
                {uploading ? (
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4 mr-2" />
                )}
                Upload
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          <Button
            variant={activeTab === "documents" ? "default" : "outline"}
            onClick={() => setActiveTab("documents")}
          >
            <FileText className="h-4 w-4 mr-2" />
            Documents ({documents.length})
          </Button>
          <Button
            variant={activeTab === "veeva" ? "default" : "outline"}
            onClick={() => setActiveTab("veeva")}
          >
            <Database className="h-4 w-4 mr-2" />
            Veeva Vault ({veevaDocuments.length})
          </Button>
          <Button
            variant={activeTab === "chat" ? "default" : "outline"}
            onClick={() => setActiveTab("chat")}
          >
            <Bot className="h-4 w-4 mr-2" />
            AI Assistant
          </Button>
        </div>

        {/* Documents Tab */}
        {activeTab === "documents" && (
          <div className="grid gap-4">
            {documents.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No documents uploaded yet</p>
                  <p className="text-sm">Upload a document to get started</p>
                </CardContent>
              </Card>
            ) : (
              documents.map((doc) => (
                <Card key={doc.document_id}>
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <h3 className="font-semibold text-lg">{doc.title || doc.filename}</h3>
                          {getStatusBadge(doc.status)}
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm text-muted-foreground mb-4">
                          <div>
                            <span className="font-medium text-foreground">File:</span> {doc.filename}
                          </div>
                          <div>
                            <span className="font-medium text-foreground">Size:</span> {formatFileSize(doc.file_size)}
                          </div>
                          <div>
                            <span className="font-medium text-foreground">Type:</span> {doc.file_type}
                          </div>
                          {doc.author && (
                            <div>
                              <span className="font-medium text-foreground">Author:</span> {doc.author}
                            </div>
                          )}
                        </div>
                        {doc.keywords && doc.keywords.length > 0 && (
                          <div className="flex gap-2 flex-wrap">
                            {doc.keywords.map((kw, i) => (
                              <Badge key={i} variant="outline">{kw}</Badge>
                            ))}
                          </div>
                        )}
                        {doc.veeva_vault_id && (
                          <p className="text-sm text-green-600 mt-2">
                            Veeva Vault ID: {doc.veeva_vault_id}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2 ml-4">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleExtract(doc.document_id)}
                          disabled={processing === doc.document_id}
                        >
                          {processing === doc.document_id ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <Sparkles className="h-4 w-4" />
                          )}
                          <span className="ml-2">Extract</span>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleLoadToVeeva(doc.document_id)}
                          disabled={processing === doc.document_id || doc.status === "loaded_to_veeva"}
                        >
                          {processing === doc.document_id ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <Database className="h-4 w-4" />
                          )}
                          <span className="ml-2">To Veeva</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleDelete(doc.document_id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}

        {/* Veeva Tab */}
        {activeTab === "veeva" && (
          <div className="grid gap-4">
            {veevaDocuments.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  <Database className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No documents in Veeva Vault</p>
                  <p className="text-sm">Load documents from the Documents tab</p>
                </CardContent>
              </Card>
            ) : (
              veevaDocuments.map((doc) => (
                <Card key={doc.vault_id}>
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-semibold text-lg mb-2">{doc.name}</h3>
                        <div className="flex gap-4 text-sm text-muted-foreground">
                          <span><span className="font-medium text-foreground">Vault ID:</span> {doc.vault_id}</span>
                          <span><span className="font-medium text-foreground">Type:</span> {doc.type}</span>
                          <span><span className="font-medium text-foreground">Version:</span> {doc.version}</span>
                        </div>
                      </div>
                      <Badge variant="success">{doc.lifecycle_state}</Badge>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}

        {/* Chat Tab */}
        {activeTab === "chat" && (
          <Card className="h-[600px] flex flex-col">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bot className="h-5 w-5" />
                Document Assistant
              </CardTitle>
              <CardDescription>
                Ask questions about your documents and the metadata extraction process
              </CardDescription>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col">
              <div className="flex-1 overflow-y-auto mb-4 space-y-4 p-4 bg-slate-50 rounded-lg">
                {messages.length === 0 ? (
                  <div className="text-center text-muted-foreground py-12">
                    <Bot className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>Start a conversation with the AI assistant</p>
                    <p className="text-sm">Ask about documents, metadata, or the Veeva loading process</p>
                  </div>
                ) : (
                  messages.map((msg, i) => (
                    <div
                      key={i}
                      className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-lg px-4 py-2 ${
                          msg.role === "user"
                            ? "bg-primary text-primary-foreground"
                            : "bg-white border shadow-sm"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    </div>
                  ))
                )}
                {chatLoading && (
                  <div className="flex justify-start">
                    <div className="bg-white border shadow-sm rounded-lg px-4 py-2">
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    </div>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask a question..."
                  onKeyDown={(e) => e.key === "Enter" && handleChat()}
                />
                <Button onClick={handleChat} disabled={chatLoading || !chatInput.trim()}>
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
          <p className="text-center text-sm text-muted-foreground">
            DocMeta - Powered by Autonomy AI Agents
          </p>
        </div>
      </footer>
    </div>
  );
}
