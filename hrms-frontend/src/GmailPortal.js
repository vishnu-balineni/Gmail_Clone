import React, { useState, useEffect, useCallback, useRef } from 'react';
import { fetchEmails, sendEmail, trashEmail, archiveEmail, unarchiveEmail } from './services/EmailService'; 
import './GmailPortal.css';

const GmailPortal = () => {
    // --- Core Application States ---
    const [emails, setEmails] = useState([]);
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [loading, setLoading] = useState(true);
    const [isCheckingAuth, setIsCheckingAuth] = useState(true); 
    const [selectedMail, setSelectedMail] = useState(null);
    const [searchQuery, setSearchQuery] = useState(""); 
    const [currentFolder, setCurrentFolder] = useState("INBOX");
    
    // --- Functional Toggle State ---
    const [showDetails, setShowDetails] = useState(false);

    // --- Pagination State ---
    const [nextPageToken, setNextPageToken] = useState("");
    const [tokenHistory, setTokenHistory] = useState([]); 

    // --- Compose/Reply/Forward Modal State ---
    const [isComposeOpen, setIsComposeOpen] = useState(false);
    const [composeData, setComposeData] = useState({ to: "", subject: "", message: "" });
    const [rawForwardHtml, setRawForwardHtml] = useState("");
    const [attachment, setAttachment] = useState(null); 

    // --- References ---
    const fileInputRef = useRef(null); 

    // --- Undo Logic States ---
    const [undoVisible, setUndoVisible] = useState(false);
    const [pendingMail, setPendingMail] = useState(null); 
    const [originalIndex, setOriginalIndex] = useState(null);
    const [countdown, setCountdown] = useState(5); 
    const [actionType, setActionType] = useState(""); 
    const deletionTimer = useRef(null);
    const intervalRef = useRef(null);

    const formatDisplayName = (rawString, fallback = "User") => {
        if (!rawString || rawString === "undefined" || rawString === "null" || rawString.trim() === "") return fallback;
        let name = rawString.split('<')[0].replace(/"/g, '').trim();
        return name || rawString;
    };

    const loadEmails = useCallback((token = "", isForward = true) => {
        setLoading(true);
        fetchEmails(token, searchQuery, currentFolder)
            .then(res => {
                setEmails(res.data.emails || []);
                setNextPageToken(res.data.nextPageToken || "");
                if (token) {
                    if (isForward) setTokenHistory(prev => [...prev, token]);
                    else setTokenHistory(prev => prev.slice(0, -1));
                } else { setTokenHistory([]); }
                setIsLoggedIn(true);
                setLoading(false);
                setIsCheckingAuth(false);
            })
            .catch(() => {
                setIsLoggedIn(false);
                setLoading(false);
                setIsCheckingAuth(false);
            });
    }, [currentFolder, searchQuery]); 

    useEffect(() => { loadEmails("", true); }, [currentFolder, loadEmails]);

    const executePendingAction = useCallback((mailId, type) => {
        let apiCall;
        if (type === "archive") apiCall = archiveEmail(mailId);
        else if (type === "restore") apiCall = unarchiveEmail(mailId);
        else apiCall = trashEmail(mailId);
        apiCall.then(() => {
            const currentToken = tokenHistory.length > 0 ? tokenHistory[tokenHistory.length - 1] : "";
            loadEmails(currentToken, false); 
        }).catch(err => console.error(`${type} error`, err));
        setUndoVisible(false);
        setPendingMail(null);
        setOriginalIndex(null);
        setActionType("");
        clearInterval(intervalRef.current);
    }, [loadEmails, tokenHistory]);

    const handleAction = (e, mail, type) => {
        if (e) e.stopPropagation();
        if (pendingMail) executePendingAction(pendingMail.id, actionType);
        const index = emails.findIndex(m => m.id === mail.id);
        setOriginalIndex(index);
        setPendingMail(mail);
        setActionType(type);
        setEmails(prev => prev.filter(m => m.id !== mail.id));
        if (selectedMail && selectedMail.id === mail.id) setSelectedMail(null);
        setCountdown(5);
        setUndoVisible(true);
        clearTimeout(deletionTimer.current);
        clearInterval(intervalRef.current);
        intervalRef.current = setInterval(() => { setCountdown(prev => (prev > 0 ? prev - 1 : 0)); }, 1000);
        deletionTimer.current = setTimeout(() => { executePendingAction(mail.id, type); }, 5000); 
    };

    const handleDelete = (e, mail) => handleAction(e, mail, "trash");
    const handleArchive = (e, mail) => handleAction(e, mail, "archive");
    const handleRestore = (e, mail) => handleAction(e, mail, "restore");

    const handleUndo = () => {
        if (!pendingMail) return;
        clearTimeout(deletionTimer.current);
        clearInterval(intervalRef.current);
        setEmails(prev => {
            const newList = [...prev];
            newList.splice(originalIndex, 0, pendingMail);
            return newList;
        });
        setUndoVisible(false);
        setPendingMail(null);
    };

    // --- SEARCH LOGIC FIX ---
    const handleSearchKeyDown = (e) => {
        if (e.key === 'Enter') {
            setSelectedMail(null);
            setTokenHistory([]); // Reset pagination for search
            loadEmails("", true); 
        }
    };

    const handleClearSearch = () => {
        setSearchQuery("");
        setSelectedMail(null);
        setTokenHistory([]);
        setTimeout(() => loadEmails("", true), 10);
    };

    const handleNext = () => { if (nextPageToken) loadEmails(nextPageToken, true); };
    const handlePrevious = () => {
        const prevToken = tokenHistory.length > 1 ? tokenHistory[tokenHistory.length - 2] : "";
        loadEmails(prevToken, false);
    };

    const handleLogin = () => { window.location.href = "http://localhost:8080/oauth2/authorization/google"; };

    const handleSendEmail = () => {
        if (!composeData.to || !composeData.subject) return; // Removed message requirement for quick replies/forwards
        
        const formData = new FormData();
        formData.append("to", composeData.to);
        formData.append("subject", composeData.subject);
        formData.append("htmlBody", `<div style="font-family: Arial;">${(composeData.message || "").replace(/\n/g, '<br>')}</div>${rawForwardHtml ? `<br><hr>${rawForwardHtml}` : ""}`);
        if (attachment) formData.append("file", attachment);

        sendEmail(formData).then(() => {
            setIsComposeOpen(false); 
            setComposeData({ to: "", subject: "", message: "" }); 
            setRawForwardHtml("");
            setAttachment(null);
            if (currentFolder === "SENT") loadEmails("", true);
        }).catch(err => console.error("Send Error:", err));
    };

    const handleReply = () => {
        if (!selectedMail) return;
        const recipient = selectedMail.from.match(/<([^>]+)>/)?.[1] || selectedMail.from;
        setComposeData({ to: recipient.trim(), subject: `Re: ${selectedMail.subject}`, message: "" });
        setRawForwardHtml(selectedMail.body); 
        setIsComposeOpen(true);
    };

    const handleForward = () => {
        if (!selectedMail) return;
        setComposeData({ to: "", subject: `Fwd: ${selectedMail.subject}`, message: `\n\n---------- Forwarded message ----------\nFrom: ${selectedMail.from}\nDate: ${selectedMail.date}\nSubject: ${selectedMail.subject}\n\n` });
        setRawForwardHtml(selectedMail.body);
        setIsComposeOpen(true);
    };

    if (isCheckingAuth) return <div className="login-container"><div className="spinner"></div><p>Securing Connection...</p></div>;
    
    if (!isLoggedIn) return (
        <div className="login-container">
            <div className="login-card fade-in">
                <h2 style={{color: '#1a73e8', marginBottom: '20px'}}>HRMS Mail Portal</h2>
                <button onClick={handleLogin} className="login-btn">Continue with Google</button>
            </div>
        </div>
    );

    return (
        <div className="hrms-layout fade-in">
            <aside className="sidebar">
                <div className="sidebar-header"><div className="logo-dot"></div><h2>HRMS</h2></div>
                <button className="compose-btn" onClick={() => { setComposeData({ to: "", subject: "", message: "" }); setAttachment(null); setRawForwardHtml(""); setIsComposeOpen(true); }}>
                    <span className="compose-icon">✏️</span> Compose
                </button>
                <nav className="sidebar-nav">
                    <div className={`sidebar-item ${currentFolder === "INBOX" ? "active" : ""}`} onClick={() => { setCurrentFolder("INBOX"); setSelectedMail(null); }}><span>📥</span> Inbox</div>
                    <div className={`sidebar-item ${currentFolder === "SENT" ? "active" : ""}`} onClick={() => { setCurrentFolder("SENT"); setSelectedMail(null); }}><span>📤</span> Sent</div>
                    <div className={`sidebar-item ${currentFolder === "ARCHIVED" ? "active" : ""}`} onClick={() => { setCurrentFolder("ARCHIVED"); setSelectedMail(null); }}><span>📦</span> Archived</div>
                    <div className={`sidebar-item ${currentFolder === "TRASH" ? "active" : ""}`} onClick={() => { setCurrentFolder("TRASH"); setSelectedMail(null); }}><span>🗑️</span> Trash</div>
                </nav>
                <div className="sidebar-footer" onClick={() => window.location.href="http://localhost:8080/logout"}>
                    <div className="sidebar-item logout-style"><span>🚪</span> Logout</div>
                </div>
            </aside>

            <main className="main-content">
                <header className="top-bar">
                    <div className="search-wrapper" style={{position: 'relative'}}>
                        🔍
                        <input 
                            type="text" 
                            className="search-box" 
                            placeholder="Search mail..." 
                            value={searchQuery} 
                            onChange={(e) => setSearchQuery(e.target.value)} 
                            onKeyDown={handleSearchKeyDown} 
                        />
                        {searchQuery && (
                            <button onClick={handleClearSearch} style={{position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#5f6368'}}>×</button>
                        )}
                    </div>
                    <div className="user-info">
                        <div className="user-details"><span className="user-name">HR Administrator</span></div>
                        <div className="user-avatar">H</div>
                    </div>
                </header>

                <div className="email-container">
                    {selectedMail ? (
                        <div className="detail-card fade-in">
                            <div className="detail-sticky-header">
                                <div className="detail-actions">
                                    <button onClick={() => { setSelectedMail(null); setShowDetails(false); }} className="back-btn">← Back</button>
                                    <div className="action-group">
                                        {(currentFolder === "ARCHIVED" || currentFolder === "TRASH") && <button onClick={(e) => handleRestore(e, selectedMail)} className="trash-btn-large">📥 Move to Inbox</button>}
                                        {(currentFolder !== "ARCHIVED" && currentFolder !== "TRASH") && <button onClick={(e) => handleArchive(e, selectedMail)} className="trash-btn-large">📦 Archive</button>}
                                        <button onClick={(e) => handleDelete(e, selectedMail)} className="trash-btn-large">🗑️ Delete</button>
                                        <button onClick={handleReply} className="reply-btn">↩ Reply</button>
                                        <button onClick={handleForward} className="reply-btn">↪ Forward</button>
                                    </div>
                                </div>
                            </div>
                            <h2 className="detail-subject">{selectedMail.subject}</h2>
                            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '2px'}}>
                                <span style={{fontWeight: 'bold', fontSize: '14px'}}>{selectedMail.from}</span>
                                <span style={{fontSize: '12px', color: '#5f6368'}}>{selectedMail.date}</span>
                            </div>
                            <div style={{fontSize: '12px', color: '#5f6368', marginBottom: '20px', position: 'relative'}}>
                                <span style={{cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px'}} onClick={() => setShowDetails(!showDetails)}>
                                    to {currentFolder === "SENT" ? selectedMail.to : "me"} 
                                    <span>{showDetails ? '▲' : '▼'}</span>
                                </span>
                                {showDetails && (
                                    <div style={{position: 'absolute', top: '20px', left: '0', background: 'white', border: '1px solid #dadce0', padding: '12px', borderRadius: '8px', zIndex: 10, boxShadow: '0 2px 10px rgba(0,0,0,0.1)', minWidth: '300px'}}>
                                        <div><strong>from:</strong> {selectedMail.from}</div>
                                        <div><strong>to:</strong> {selectedMail.to || "me"}</div>
                                        <div><strong>date:</strong> {selectedMail.date}</div>
                                        <div><strong>subject:</strong> {selectedMail.subject}</div>
                                    </div>
                                )}
                            </div>
                            <div className="detail-body-full" dangerouslySetInnerHTML={{ __html: selectedMail.body }} />

                            {/* --- ATTACHMENT DISPLAY AREA --- */}
                            {selectedMail.attachments && selectedMail.attachments.length > 0 && (
                                <div style={{ marginTop: '25px', paddingTop: '15px', borderTop: '1px solid #f1f3f4' }}>
                                    <div style={{ fontSize: '13px', fontWeight: '600', color: '#5f6368', marginBottom: '10px' }}>Attachments</div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                                        {selectedMail.attachments.split(',').map((fileInfo, i) => {
                                            const [name, attachId] = fileInfo.split(':');
                                            const downloadUrl = `http://localhost:8080/api/mail/download/${selectedMail.id}/${attachId}?filename=${encodeURIComponent(name)}`;
                                            return (
                                                <div key={i} style={{ display: 'flex', alignItems: 'center', padding: '8px 12px', background: '#f8f9fa', border: '1px solid #dadce0', borderRadius: '6px', fontSize: '12px', color: '#3c4043' }}>
                                                    <span style={{ marginRight: '8px', fontSize: '16px' }}>📄</span>
                                                    <span style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                                                    <button type="button" onClick={() => window.open(downloadUrl, '_blank')} style={{ marginLeft: '10px', border: 'none', background: 'none', color: '#1a73e8', cursor: 'pointer', fontSize: '11px', fontWeight: '600' }}>
                                                        Download
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div className="bottom-reply-box" style={{marginTop: '30px', display: 'flex', gap: '15px', borderTop: '1px solid #f1f3f4', paddingTop: '20px'}}>
                                <button onClick={handleReply} className="action-outline-btn">↩ Reply</button>
                                <button onClick={handleForward} className="action-outline-btn">↪ Forward</button>
                            </div>
                        </div>
                    ) : (
                        <div className="fade-in">
                            <div className="inbox-list">
                                {loading ? (
                                    Array(10).fill(0).map((_, i) => (<div key={i} className="mail-card skeleton-row"><div className="skeleton-element name-box"></div><div className="skeleton-element subject-box"></div></div>))
                                ) : (
                                    emails.map((mail) => (
                                        <div key={mail.id} className="mail-card" onClick={() => setSelectedMail(mail)}>
                                            <div className="sender-name">{currentFolder === "SENT" ? `To: ${formatDisplayName(mail.to)}` : formatDisplayName(mail.from)}</div>
                                            <div className="subject-preview"><span className="subject-text">{mail.subject}</span><span className="snippet-text"> - {mail.snippet}</span></div>
                                            <div className="mail-card-hover-actions">
                                                {(currentFolder === "ARCHIVED" || currentFolder === "TRASH") && <button className="hover-action-btn" onClick={(e) => handleRestore(e, mail)}>📥</button>}
                                                {(currentFolder !== "ARCHIVED" && currentFolder !== "TRASH") && <button className="hover-action-btn" onClick={(e) => handleArchive(e, mail)}>📦</button>}
                                                <button className="hover-action-btn" onClick={(e) => handleDelete(e, mail)}>🗑️</button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                            <footer className="pagination-bar">
                                <div className="nav-group">
                                    <button className="nav-btn" onClick={handlePrevious} disabled={tokenHistory.length === 0}>‹</button>
                                    <button className="nav-btn" onClick={handleNext} disabled={!nextPageToken}>›</button>
                                </div>
                            </footer>
                        </div>
                    )}
                </div>
                {undoVisible && (
                    <div className="undo-toast fade-in-up">
                        <span>{actionType === "archive" ? "Archiving" : actionType === "restore" ? "Restoring" : "Deleting"} in {countdown}s...</span>
                        <button className="undo-btn" onClick={handleUndo}>UNDO</button>
                    </div>
                )}
            </main>

            {isComposeOpen && (
                <div className="compose-modal fade-in">
                    <div className="compose-header"><span>New Message</span><button className="close-modal" onClick={() => setIsComposeOpen(false)}>×</button></div>
                    <div className="compose-body">
                        <input type="text" placeholder="Recipients" value={composeData.to} onChange={(e) => setComposeData({...composeData, to: e.target.value})} />
                        <input type="text" placeholder="Subject" value={composeData.subject} onChange={(e) => setComposeData({...composeData, subject: e.target.value})} />
                        <textarea autoFocus placeholder="Type message..." rows="12" value={composeData.message} onChange={(e) => setComposeData({...composeData, message: e.target.value})} />
                        {attachment && (
                            <div style={{display: 'flex', alignItems: 'center', background: '#f1f3f4', padding: '5px 12px', borderRadius: '16px', fontSize: '12px', width: 'fit-content', marginTop: '10px', color: '#202124'}}>
                                📎 {attachment.name}
                                <button onClick={() => setAttachment(null)} style={{marginLeft: '8px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: 'bold'}}>×</button>
                            </div>
                        )}
                    </div>
                    <div className="compose-footer" style={{display: 'flex', alignItems: 'center', gap: '15px'}}>
                        <button className="send-btn" onClick={handleSendEmail}>Send</button>
                        <button onClick={() => fileInputRef.current.click()} style={{ background: '#f1f3f4', border: '1px solid #dadce0', borderRadius: '4px', padding: '4px 8px', cursor: 'pointer', fontSize: '18px', color: '#444', display: 'flex', alignItems: 'center', gap: '5px' }}>
                            📎 <span style={{fontSize: '12px', fontWeight: '500'}}>Attach</span>
                        </button>
                        <input type="file" ref={fileInputRef} style={{display: 'none'}} onChange={(e) => setAttachment(e.target.files[0])} />
                    </div>
                </div>
            )}
        </div>
    );
};

export default GmailPortal;