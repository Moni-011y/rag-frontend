import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';

// Configure Axios base URL for deployment
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';
const api = axios.create({
    baseURL: API_BASE_URL
});
import { Plus, MessageSquare, FileText, Upload, Trash2, Menu, ChevronLeft, Loader2, X, Clock, Copy, Edit2, Download, Search, Send, Paperclip, Volume2, VolumeX } from 'lucide-react';
import botAvatar from './assets/bot-avatar.png';
import emptyChatImg from './assets/empty-chat.png';
import { useDropzone } from 'react-dropzone';
import MarkdownIt from 'markdown-it';

const md = new MarkdownIt();


interface Message {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    sources?: string[];
    timestamp: Date;
}

interface ChatSession {
    id: string;
    name: string;
    messages: Message[];
    timestamp: Date;
}

interface Document {
    filename: string;
}

export default function App() {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [documents, setDocuments] = useState<Document[]>([]);
    const [sessionId, setSessionId] = useState(() => Math.random().toString(36).substring(7));
    const [isSidebarOpen, setIsSidebarOpen] = useState(true);
    const [isDocsOpen, setIsDocsOpen] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const [allChats, setAllChats] = useState<ChatSession[]>(() => {
        const saved = localStorage.getItem('rag_chats');
        return saved ? JSON.parse(saved) : [];
    });

    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        fetchDocuments();
    }, []);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

    useEffect(() => {
        localStorage.setItem('rag_chats', JSON.stringify(allChats));
    }, [allChats]);

    const createNewChat = () => {
        if (messages.length > 0) {
            updateCurrentSession();
        }
        setMessages([]);
        const newId = Math.random().toString(36).substring(7);
        setSessionId(newId);
        setIsHistoryOpen(false);
    };

    const updateCurrentSession = () => {
        if (messages.length === 0) return;

        setAllChats(prev => {
            const existing = prev.findIndex(c => c.id === sessionId);
            if (existing !== -1) {
                const updated = [...prev];
                updated[existing] = { ...updated[existing], messages };
                return updated;
            } else {
                return [{
                    id: sessionId,
                    name: messages[0].content.substring(0, 30) + (messages[0].content.length > 30 ? '...' : ''),
                    messages,
                    timestamp: new Date()
                }, ...prev];
            }
        });
    };

    const switchSession = (session: ChatSession) => {
        updateCurrentSession();
        setSessionId(session.id);
        setMessages(session.messages);
        setIsHistoryOpen(false);
        setIsDocsOpen(false);
    };

    const deleteSession = (sessionToDeleteId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setAllChats(prev => prev.filter(c => c.id !== sessionToDeleteId));
        if (sessionId === sessionToDeleteId) {
            setMessages([]);
            const newId = Math.random().toString(36).substring(7);
            setSessionId(newId);
        }
    };

    const fetchDocuments = async () => {
        try {
            const res = await api.get('/api/documents');
            setDocuments(res.data.documents.map((d: string) => ({ filename: d })));
        } catch (err) {
            console.error("Failed to fetch documents", err);
        }
    };

    const onDrop = async (acceptedFiles: File[]) => {
        setIsUploading(true);
        const formData = new FormData();
        acceptedFiles.forEach(file => formData.append('files', file));

        try {
            const res = await api.post('/api/upload', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            const failed = res.data.results.filter((r: any) => r.status === 'error');
            if (failed.length > 0) {
                alert("Some files failed to upload: " + failed.map((f: any) => `${f.filename}: ${f.message}`).join(', '));
            }

            fetchDocuments();
            setNotification({ message: "Document uploaded successfully", type: 'success' });
            setTimeout(() => setNotification(null), 3000);
        } catch (err: any) {
            console.error("Upload failed", err);
            setNotification({ message: "Upload failed: " + (err.response?.data?.detail || err.message), type: 'error' });
            setTimeout(() => setNotification(null), 5000);
        } finally {
            setIsUploading(false);
        }
    };

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'application/pdf': ['.pdf'],
            'text/plain': ['.txt'],
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
        }
    });

    const handleSendMessage = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim() || isLoading) return;

        const userMsg: Message = {
            id: Date.now().toString(),
            role: 'user',
            content: input,
            timestamp: new Date()
        };

        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setIsLoading(true);

        try {
            const res = await api.post('/api/chat', {
                message: input,
                session_id: sessionId
            });

            const assistantMsg: Message = {
                id: (Date.now() + 1).toString(),
                role: 'assistant',
                content: res.data.response,
                sources: res.data.sources,
                timestamp: new Date()
            };

            setMessages(prev => [...prev, assistantMsg]);

            // Auto-update history on new message
            setAllChats(chats => {
                const existing = chats.findIndex(c => c.id === sessionId);
                const updatedMessages = [...messages, userMsg, assistantMsg];
                if (existing !== -1) {
                    const updated = [...chats];
                    updated[existing] = { ...updated[existing], messages: updatedMessages };
                    return updated;
                } else {
                    return [{
                        id: sessionId,
                        name: userMsg.content.substring(0, 30) + (userMsg.content.length > 30 ? '...' : ''),
                        messages: updatedMessages,
                        timestamp: new Date()
                    }, ...chats];
                }
            });
        } catch (err: any) {
            console.error("Chat failed", err);
            alert("Chat failed: " + (err.response?.data?.detail || err.message));
        } finally {
            setIsLoading(false);
        }
    };

    const deleteDoc = async (filename: string) => {
        try {
            await api.delete(`/api/documents/${filename}`);
            fetchDocuments();
        } catch (err) {
            console.error("Delete failed", err);
        }
    };

    const toggleSpeech = (m: Message) => {
        if (speakingMessageId === m.id) {
            window.speechSynthesis.cancel();
            setSpeakingMessageId(null);
        } else {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(m.content);
            utterance.onend = () => setSpeakingMessageId(null);
            utterance.onerror = () => setSpeakingMessageId(null);
            setSpeakingMessageId(m.id);
            window.speechSynthesis.speak(utterance);
        }
    };

    return (
        <div className="flex h-screen w-screen overflow-hidden p-6 font-lumina">
            {/* Background Mesh (Optional/Extra) */}
            <div className="fixed inset-0 -z-10 bg-[radial-gradient(circle_at_top_left,_var(--lumina-accent)_0%,_transparent_40%),radial-gradient(circle_at_bottom_right,_#E0F2FE_0%,_transparent_40%)]" />

            {/* Floating Sidebar */}
            <motion.aside
                initial={false}
                animate={{ width: isSidebarOpen ? 72 : 0, opacity: isSidebarOpen ? 1 : 0 }}
                className="glass rounded-3xl shrink-0 overflow-hidden flex flex-col items-center py-8 mr-6 lumina-shadow z-30"
            >
                <div className="mb-8">
                    <button onClick={() => setIsSidebarOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors">
                        <ChevronLeft size={20} />
                    </button>
                </div>

                <nav className="flex flex-col gap-8 flex-1">
                    <button
                        onClick={createNewChat}
                        className="p-3 bg-blue-500 text-white rounded-2xl shadow-lg shadow-blue-500/30 hover:bg-blue-600 transition-all active:scale-95"
                    >
                        <Plus size={24} />
                    </button>
                    <button
                        onClick={() => {
                            setIsHistoryOpen(!isHistoryOpen);
                            setIsDocsOpen(false);
                        }}
                        className={`p-3 rounded-2xl transition-colors ${isHistoryOpen ? 'text-blue-500 bg-blue-50/50' : 'text-slate-400 hover:text-blue-500'}`}
                    >
                        <MessageSquare size={24} />
                    </button>
                    <button className="p-3 text-slate-400 hover:text-blue-500 transition-colors">
                        <Clock size={24} />
                    </button>
                    <button
                        onClick={() => {
                            setIsDocsOpen(!isDocsOpen);
                            setIsHistoryOpen(false);
                        }}
                        className={`p-3 rounded-2xl transition-colors ${isDocsOpen ? 'text-blue-500 bg-blue-50/50' : 'text-slate-400 hover:text-blue-500'}`}
                    >
                        <FileText size={24} />
                    </button>
                </nav>

                <div className="mt-auto">
                    <div className="w-10 h-10 rounded-full bg-slate-900 flex items-center justify-center text-white text-xs font-bold">
                        M
                    </div>
                </div>
            </motion.aside>

            {/* Document Drawer */}
            <AnimatePresence>
                {isDocsOpen && (
                    <motion.div
                        initial={{ x: -300, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        exit={{ x: -300, opacity: 0 }}
                        className="fixed left-[110px] top-6 bottom-6 w-72 glass rounded-[2rem] lumina-shadow z-20 flex flex-col overflow-hidden p-6"
                    >
                        <div className="flex items-center justify-between mb-6">
                            <h3 className="font-bold text-slate-800">Documents</h3>
                            <button onClick={() => setIsDocsOpen(false)} className="text-slate-400 hover:text-slate-600">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto space-y-3 custom-scrollbar">
                            {documents.length === 0 ? (
                                <p className="text-sm text-slate-400 text-center mt-10">No documents uploaded</p>
                            ) : (
                                documents.map((doc) => (
                                    <div key={doc.filename} className="bg-white/50 p-3 rounded-xl flex items-center justify-between group border border-transparent hover:border-white transition-all">
                                        <div className="flex items-center gap-2 overflow-hidden">
                                            <FileText className="text-blue-500 shrink-0" size={16} />
                                            <span className="text-xs text-slate-600 truncate">{doc.filename}</span>
                                        </div>
                                        <button
                                            onClick={() => deleteDoc(doc.filename)}
                                            className="text-slate-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Notifications */}
            <AnimatePresence>
                {notification && (
                    <motion.div
                        initial={{ y: -50, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -50, opacity: 0 }}
                        className={`fixed top-10 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 font-medium text-sm
                            ${notification.type === 'success' ? 'bg-green-500 text-white' : 'bg-red-500 text-white'}`}
                    >
                        {notification.type === 'success' && <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center">✓</div>}
                        {notification.message}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* History Drawer */}
            <AnimatePresence mode="wait">
                {isHistoryOpen && (
                    <motion.div
                        initial={{ x: -400, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        exit={{ x: -400, opacity: 0 }}
                        transition={{ type: "spring", damping: 20, stiffness: 100 }}
                        className="fixed left-[110px] top-6 bottom-6 w-80 glass rounded-[2rem] lumina-shadow z-20 flex flex-col overflow-hidden p-6"
                    >
                        <div className="flex items-center justify-between mb-6">
                            <h3 className="font-bold text-slate-800">History</h3>
                            <button onClick={() => setIsHistoryOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto space-y-3 custom-scrollbar pr-2">
                            {allChats.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-slate-400 gap-2 opacity-60">
                                    <Clock size={40} strokeWidth={1} />
                                    <p className="text-xs">No chat history yet</p>
                                </div>
                            ) : (
                                allChats.map((chat) => (
                                    <button
                                        key={chat.id}
                                        onClick={() => switchSession(chat)}
                                        className={`w-full text-left p-4 rounded-2xl transition-all border flex flex-col gap-1 group relative
                                            ${sessionId === chat.id
                                                ? 'bg-blue-50 border-blue-100 shadow-sm'
                                                : 'bg-white/50 border-transparent hover:border-white shadow-none'}`}
                                    >
                                        <div className="flex items-center justify-between w-full">
                                            <span className={`text-sm font-semibold truncate pr-8 ${sessionId === chat.id ? 'text-blue-600' : 'text-slate-700'}`}>
                                                {chat.name}
                                            </span>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    onClick={(e) => deleteSession(chat.id, e)}
                                                    className="text-slate-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100 p-1"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                                <Clock size={12} className={sessionId === chat.id ? 'text-blue-400' : 'text-slate-300'} />
                                            </div>
                                        </div>
                                        <div className="text-[10px] text-slate-400 flex items-center justify-between">
                                            <span>{chat.messages.length} messages</span>
                                            <span>{new Date(chat.timestamp).toLocaleDateString()}</span>
                                        </div>
                                    </button>
                                ))
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Main Chat Card */}
            <main className="flex-1 glass-card rounded-[3rem] flex flex-col overflow-hidden relative">
                {/* Header */}
                <header className="h-20 flex items-center px-10 justify-between z-10">
                    <div className="flex items-center gap-3">
                        {!isSidebarOpen && (
                            <button onClick={() => setIsSidebarOpen(true)} className="p-2 hover:bg-black/5 rounded-lg mr-2">
                                <Menu size={20} />
                            </button>
                        )}
                        <div className="bg-white p-1 rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                            <img src={botAvatar} alt="MoniVerse" className="w-8 h-8 object-contain" />
                        </div>
                        <h1 className="text-xl font-black tracking-tighter text-slate-800 ">MoniVerse</h1>
                    </div>

                    <div className="flex items-center gap-4">
                        <div {...getRootProps()} className="cursor-pointer">
                            <input {...getInputProps()} />
                            <div className="flex items-center gap-2 bg-blue-500 text-white px-5 py-2.5 rounded-full text-sm font-semibold shadow-lg shadow-blue-500/30 hover:bg-blue-600 transition-all active:scale-95">
                                {isUploading ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                                <span>Upload Source</span>
                            </div>
                        </div>
                    </div>
                </header>

                {/* Chat Area */}
                <div ref={scrollRef} className="flex-1 overflow-y-auto px-10 py-6 space-y-8 custom-scrollbar">
                    {messages.length === 0 && (
                        <div className="h-full flex flex-col items-center justify-center">
                            <motion.div
                                animate={{
                                    y: [0, -20, 0],
                                }}
                                transition={{
                                    duration: 4,
                                    repeat: Infinity,
                                    ease: "easeInOut"
                                }}
                                className="flex flex-col items-center relative"
                            >
                                <div className="w-80 h-80 relative mb-8">
                                    <img
                                        src={emptyChatImg}
                                        alt="Empty Chat"
                                        className="w-full h-full object-contain drop-shadow-2xl"
                                    />
                                    {/* Subtle shadow below the floating image */}
                                    <motion.div
                                        animate={{
                                            scale: [1, 0.8, 1],
                                            opacity: [0.2, 0.1, 0.2]
                                        }}
                                        transition={{
                                            duration: 4,
                                            repeat: Infinity,
                                            ease: "easeInOut"
                                        }}
                                        className="absolute -bottom-6 left-1/2 -translate-x-1/2 w-40 h-4 bg-black/20 blur-xl rounded-full"
                                    />
                                </div>
                                <p className="text-slate-400 font-medium tracking-wide">Upload files or just start typing to begin.</p>
                            </motion.div>
                        </div>
                    )}

                    <AnimatePresence initial={false}>
                        {messages.map((m) => (
                            <motion.div
                                key={m.id}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                            >
                                <div className="flex items-start gap-4 max-w-[80%]">
                                    {m.role === 'assistant' && (
                                        <div className="bg-white p-1 rounded-xl shadow-sm self-end border border-slate-100 overflow-hidden">
                                            <img src={botAvatar} alt="Bot" className="w-7 h-7 object-contain" />
                                        </div>
                                    )}
                                    <div className="flex flex-col gap-2">
                                        <div className={`rounded-[2rem] px-6 py-4 ${m.role === 'user'
                                            ? 'user-bubble text-white shadow-lg shadow-blue-500/20'
                                            : 'bg-white/80 text-slate-800'
                                            }`}>
                                            <div
                                                className={`prose prose-sm ${m.role === 'user' ? 'prose-invert' : 'prose-slate'}`}
                                                dangerouslySetInnerHTML={{ __html: md.render(m.content) }}
                                            />
                                        </div>

                                        {/* Feedback Icons (Simulated as in image) */}
                                        <div className={`flex gap-3 px-4 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                            {m.role === 'assistant' && (
                                                <button
                                                    onClick={() => toggleSpeech(m)}
                                                    className={`transition-colors ${speakingMessageId === m.id ? 'text-blue-600' : 'text-slate-400 hover:text-blue-500'}`}
                                                >
                                                    {speakingMessageId === m.id ? <VolumeX size={14} /> : <Volume2 size={14} />}
                                                </button>
                                            )}
                                            <button className="text-slate-400 hover:text-blue-500 transition-colors">
                                                <Copy size={14} />
                                            </button>
                                            <button className="text-slate-400 hover:text-blue-500 transition-colors">
                                                <Edit2 size={14} />
                                            </button>
                                        </div>
                                    </div>
                                    {m.role === 'user' && (
                                        <div className="flex flex-col gap-1 items-center self-end mb-8">
                                            <div className="flex -space-x-1">
                                                <div className="w-5 h-5 rounded-full bg-green-500 border-2 border-white flex items-center justify-center">
                                                    <MessageSquare size={10} className="text-white" />
                                                </div>
                                                <div className="w-5 h-5 rounded-full bg-orange-400 border-2 border-white flex items-center justify-center">
                                                    <span className="text-[10px]">😊</span>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {m.sources && m.sources.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-2 px-10">
                                        {m.sources.map(s => (
                                            <span key={s} className="text-[10px] px-2 py-0.5 rounded-full bg-white/50 border border-white flex items-center gap-1 text-slate-500">
                                                <FileText size={10} /> {s}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </motion.div>
                        ))}
                    </AnimatePresence>
                    {isLoading && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start items-center gap-3">
                            <div className="bg-white p-1 rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                                <img src={botAvatar} alt="Bot" className="w-7 h-7 object-contain" />
                            </div>
                            <div className="bg-white/80 rounded-2xl px-6 py-4 flex gap-2 items-center text-slate-500">
                                <Loader2 className="animate-spin text-blue-500" size={18} />
                                <span className="text-sm">Generating response...</span>
                            </div>
                        </motion.div>
                    )}
                </div>

                {/* Input Area */}
                <div className="px-10 pb-10 pt-4">
                    <form
                        onSubmit={handleSendMessage}
                        className="max-w-4xl mx-auto flex items-center gap-3 bg-white/90 backdrop-blur-xl rounded-[2rem] px-8 py-4 shadow-xl shadow-blue-900/5 relative group border border-white focus-within:ring-2 focus-within:ring-blue-500/20 transition-all"
                    >
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Ask anything..."
                            className="flex-1 bg-transparent border-none focus:outline-none text-slate-800 placeholder:text-slate-400"
                        />
                        <div className="flex items-center gap-4 text-slate-300">
                            <button type="button" className="hover:text-blue-500 transition-colors">
                                <Paperclip size={20} />
                            </button>
                            <button
                                type="submit"
                                disabled={isLoading || !input.trim()}
                                className="text-blue-500 hover:text-blue-600 disabled:opacity-30 transition-colors"
                            >
                                <Send size={20} />
                            </button>
                        </div>
                    </form>
                </div>
            </main>
        </div>
    );
}
