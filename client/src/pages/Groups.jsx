import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FaArrowLeft, FaCircleInfo, FaEllipsisVertical, FaFlag, FaLock, FaLockOpen, FaMagnifyingGlass, FaPaperclip, FaPaperPlane, FaPhotoFilm, FaPlus, FaRightFromBracket, FaTrash, FaUser, FaUsers, FaXmark } from "react-icons/fa6";
import { addGroupMembers, clearGroupChat, createGroup, deleteGroupInboxItem, getGroupMessages, getGroups, leaveGroup, removeGroupMember, sendGroupMessage, setGroupLock } from "../api/groupApi";
import { submitReport } from "../api/reportApi";
import { getAllUsers } from "../api/userApi";
import { getCurrentUserId } from "../utils/session";
import socket, { connectSocket } from "../socket";
import { uploadUserFiles } from "../api/uploadApi";
import ChatMedia from "../components/ChatMedia";

const timeLabel = (date) => date ? new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

function Groups() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const currentUserId = getCurrentUserId();
  const [groups, setGroups] = useState([]);
  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [membersToAdd, setMembersToAdd] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [showManageMembers, setShowManageMembers] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [activePanel, setActivePanel] = useState("");
  const [searchText, setSearchText] = useState("");
  const [inboxMenu, setInboxMenu] = useState(null);
  const [mediaOnly, setMediaOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const messagesRef = useRef(null);

  const activeGroup = groups.find((group) => group._id === groupId) || null;
  const availableUsers = useMemo(
    () => users.filter((user) => user._id !== currentUserId),
    [users, currentUserId]
  );
  const addableUsers = useMemo(() => {
    const memberIds = new Set((activeGroup?.members || []).map((member) => member._id));
    const startup = activeGroup?.startupId;
    const allowedIds = startup
      ? new Set([startup.founder?._id, ...(startup.teamMembers || []).map((member) => member._id)].filter(Boolean))
      : null;
    return availableUsers.filter((user) => !memberIds.has(user._id) && (!allowedIds || allowedIds.has(user._id)));
  }, [activeGroup, availableUsers]);
  const isCreator = activeGroup?.createdBy?._id === currentUserId;
  const canManageMembers = Boolean(activeGroup && (activeGroup.startupId
    ? isCreator
    : activeGroup.admins?.some((admin) => admin._id === currentUserId)));
  const visibleMessages = useMemo(() => messages.filter((item) => {
    const matchesSearch = !searchText.trim() || `${item.message || ""} ${item.sender?.name || ""}`.toLowerCase().includes(searchText.trim().toLowerCase());
    return matchesSearch && (!mediaOnly || item.attachments?.length > 0);
  }), [messages, searchText, mediaOnly]);

  const refreshGroups = useCallback(async () => {
    try {
      const { data } = await getGroups();
      setGroups(data);
    } catch (loadError) {
      setError(loadError.response?.data?.message || "Could not load groups.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      refreshGroups();
      getAllUsers().then(({ data }) => setUsers(data)).catch(() => {});
    });
  }, [refreshGroups]);

  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (live) {
        setInboxMenu(null);
        if (!groupId) setMessages([]);
      }
    });
    if (!groupId) {
      return () => { live = false; };
    }
    getGroupMessages(groupId)
      .then(({ data }) => { if (live) setMessages(data.messages || []); })
      .catch((loadError) => { if (live) setError(loadError.response?.data?.message || "Could not load group messages."); });
    return () => { live = false; };
  }, [groupId]);

  useEffect(() => {
    if (!groupId || !activeGroup || !messagesRef.current) return;
    requestAnimationFrame(() => {
      const container = messagesRef.current;
      if (container) container.scrollTo({ top: container.scrollHeight, behavior: "auto" });
    });
  }, [groupId, activeGroup, messages]);

  useEffect(() => {
    if (!groupId) return;
    requestAnimationFrame(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
    });
  }, [groupId, activeGroup?._id]);

  useEffect(() => {
    connectSocket();
    const handleGroupMessage = (nextMessage) => {
      const previewText = nextMessage.message || (nextMessage.attachments?.some((item) => item.contentType?.startsWith("video/")) ? "🎥 Video" : "📷 Photo");
      setGroups((current) => current.map((group) => group._id === nextMessage.groupId
        ? { ...group, lastMessage: previewText, lastMessageAt: nextMessage.createdAt, lastMessageSender: nextMessage.sender }
        : group).sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0)));
      if (nextMessage.groupId === groupId) {
        setMessages((current) => current.some((item) => item._id === nextMessage._id) ? current : [...current, nextMessage]);
      }
    };
    const handleGroupUpdate = () => refreshGroups();
    const handleGroupCleared = (payload) => { if (payload.groupId === groupId) setMessages([]); };
    socket.on("group_message", handleGroupMessage);
    socket.on("group_updated", handleGroupUpdate);
    socket.on("group_chat_cleared", handleGroupCleared);
    return () => {
      socket.off("group_message", handleGroupMessage);
      socket.off("group_updated", handleGroupUpdate);
      socket.off("group_chat_cleared", handleGroupCleared);
    };
  }, [groupId, refreshGroups]);

  const toggleSelection = (setter, value) => setter((current) =>
    current.includes(value) ? current.filter((item) => item !== value) : [...current, value]
  );

  const handleCreate = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const { data } = await createGroup({ name: groupName, description, memberIds: selectedMembers });
      setGroups((current) => [data, ...current]);
      setGroupName("");
      setDescription("");
      setSelectedMembers([]);
      setShowCreate(false);
      navigate(`/groups/${data._id}`);
    } catch (createError) {
      setError(createError.response?.data?.message || "Could not create group.");
    }
  };

  const handleAddMembers = async (event) => {
    event.preventDefault();
    if (!membersToAdd.length || !groupId) return;
    setError("");
    try {
      const { data } = await addGroupMembers(groupId, membersToAdd);
      setGroups((current) => current.map((group) => group._id === data._id ? data : group));
      setMembersToAdd([]);
      setShowAddMembers(false);
    } catch (addError) {
      setError(addError.response?.data?.message || "Could not add members.");
    }
  };

  const handleRemoveMember = async (member) => {
    if (!window.confirm(`Remove ${member.name} from this group?`)) return;
    setError("");
    try {
      const { data } = await removeGroupMember(groupId, member._id);
      setGroups((current) => current.map((group) => group._id === data._id ? data : group));
    } catch (removeError) {
      setError(removeError.response?.data?.message || "Could not remove this member.");
    }
  };

  const handleGroupLock = async () => {
    if (!activeGroup) return;
    setError("");
    try {
      const { data } = await setGroupLock(activeGroup._id, !activeGroup.chatLocked);
      setGroups((current) => current.map((group) => group._id === data._id ? data : group));
    } catch (lockError) {
      setError(lockError.response?.data?.message || "Could not update chat lock.");
    }
  };

  const handleLeaveGroup = async () => {
    if (!activeGroup || !window.confirm(`Leave ${activeGroup.name}?`)) return;
    try {
      await leaveGroup(activeGroup._id);
      setGroups((current) => current.filter((group) => group._id !== activeGroup._id));
      setMessages([]);
      setShowOptions(false);
      navigate("/groups");
    } catch (leaveError) {
      setError(leaveError.response?.data?.message || "Could not leave this group.");
    }
  };

  const handleDeleteGroupInboxItem = async (group) => {
    setInboxMenu(null);
    try {
      await deleteGroupInboxItem(group._id);
      setGroups((current) => current.filter((item) => item._id !== group._id));
      if (groupId === group._id) {
        setMessages([]);
        navigate("/groups");
      }
    } catch (deleteError) {
      setError(deleteError.response?.data?.message || "Could not delete this group from your inbox.");
    }
  };

  const handleClearChat = async () => {
    if (!activeGroup || !window.confirm(`Clear every message and attachment from ${activeGroup.name} for all members? This cannot be undone.`)) return;
    try {
      await clearGroupChat(activeGroup._id);
      setMessages([]);
      setGroups((current) => current.map((group) => group._id === activeGroup._id ? { ...group, lastMessage: "" } : group));
      setShowOptions(false);
    } catch (clearError) {
      setError(clearError.response?.data?.message || "Could not clear this chat.");
    }
  };

  const handleReportChat = async () => {
    const target = activeGroup?.members?.find((member) => member._id !== currentUserId);
    if (!activeGroup || !target) return setError("There is no other group member to include in this report.");
    const reason = window.prompt("Why are you reporting this chat? Enter spam, misleading, harassment, impersonation, or other.", "other")?.trim().toLowerCase();
    if (!reason) return;
    if (!["spam", "misleading", "harassment", "impersonation", "other"].includes(reason)) return setError("Choose spam, misleading, harassment, impersonation, or other.");
    const details = window.prompt("Add details about this group chat (optional).", "") || "";
    try {
      await submitReport({ targetType: "user", targetId: target._id, reason, details: `Group chat report for “${activeGroup.name}” (${activeGroup._id}). ${details}` });
      setShowOptions(false);
      setError("Report sent to the moderation team.");
    } catch (reportError) {
      setError(reportError.response?.data?.message || "Could not submit this report.");
    }
  };

  const handleOption = (panel) => {
    setShowOptions(false);
    setActivePanel((current) => current === panel ? "" : panel);
    setMediaOnly(panel === "media");
    if (panel !== "search") setSearchText("");
  };

  const handleSend = async (event) => {
    event.preventDefault();
    if ((!message.trim() && !selectedFiles.length) || !groupId || sending) return;
    setSending(true);
    setError("");
    try {
      const uploads = selectedFiles.length
        ? await uploadUserFiles({
            files: selectedFiles,
            purpose: "chat",
            maxFiles: 4,
            maxFileSize: 50 * 1024 * 1024,
            allowedTypes: new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp", "video/mp4", "video/webm", "video/quicktime"]),
          })
        : [];
      const { data } = await sendGroupMessage(groupId, message.trim(), uploads.map(({ assetId }) => ({ assetId })));
      setMessages((current) => current.some((item) => item._id === data._id) ? current : [...current, data]);
      setMessage("");
      setSelectedFiles([]);
    } catch (sendError) {
      setError(sendError.message || sendError.response?.data?.message || "Message could not be sent.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="page-shell page-wide">
      <div className="section-head">
        <div>
          <p className="eyebrow">FounderVerse groups</p>
          <h1 className="page-title">Group Chats</h1>
          <p className="page-subtitle">Create a group, bring members together, and chat in one place.</p>
        </div>
        <Link to="/chat" className="btn btn-secondary"><FaArrowLeft /> Direct Chats</Link>
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg border border-rose-300/20 bg-rose-300/10 p-3 text-sm text-rose-100">{error}</p>}

      <section className="grid min-h-[min(72vh,760px)] gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="glass-panel flex min-h-0 flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 p-4">
            <h2 className="flex items-center gap-2 text-xl font-black"><FaUsers className="text-cyan-200" /> Groups</h2>
            <button type="button" className="btn btn-primary icon-btn" title="Create group" onClick={() => setShowCreate((value) => !value)}><FaPlus /></button>
          </div>

          {showCreate && (
            <form onSubmit={handleCreate} className="max-h-[60vh] space-y-3 overflow-y-auto border-b border-white/10 p-4">
              <h3 className="font-bold">Create a group</h3>
              <input className="field" value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Group name" maxLength={80} required />
              <textarea className="textarea" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Description (optional)" maxLength={500} />
              <p className="text-xs text-slate-400">Choose members to add now. You can add more later.</p>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {availableUsers.map((user) => (
                  <label key={user._id} className="flex cursor-pointer items-center gap-2 rounded p-2 hover:bg-white/5">
                    <input type="checkbox" checked={selectedMembers.includes(user._id)} onChange={() => toggleSelection(setSelectedMembers, user._id)} />
                    <span className="truncate text-sm">{user.name}</span>
                  </label>
                ))}
              </div>
              <button type="submit" className="btn btn-primary w-full">Create group</button>
            </form>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {loading ? <p className="p-3 text-sm text-slate-400">Loading groups…</p> : groups.length === 0 ? <p className="p-3 text-sm text-slate-400">No groups yet. Create one to start chatting.</p> : groups.map((group) => (
              <div key={group._id} className="mb-2" onContextMenu={(event) => { event.preventDefault(); setInboxMenu({ id: group._id, x: event.clientX, y: event.clientY, group }); }}>
              <Link to={`/groups/${group._id}`} className={`block rounded-lg border p-3 transition ${groupId === group._id ? "border-cyan-300/50 bg-cyan-300/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>
                <p className="flex items-center gap-2 truncate font-bold">{group.name}{group.startupId && <span className="rounded-full border border-cyan-300/30 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">Startup</span>}{group.chatLocked && <FaLock className="shrink-0 text-amber-200" title="Chat locked" />}</p>
                <p className="mt-1 truncate text-xs text-slate-400">{group.lastMessage || `${group.members.length} members`}</p>
              </Link>
              </div>
            ))}
          </div>
        </aside>

        <div className="glass-panel flex min-h-[60vh] min-w-0 flex-col overflow-hidden">
          {!activeGroup ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
              <FaUsers className="text-4xl text-cyan-200" />
              <h2 className="mt-4 text-2xl font-black text-white">Choose a group</h2>
              <p className="mt-2">Select a group or create one to start a group conversation.</p>
            </div>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4">
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-black">{activeGroup.name}</h2>
                  {activeGroup.startupId && <Link to={`/startups/${activeGroup.startupId._id}`} className="text-xs text-cyan-200 hover:underline">{activeGroup.startupId.title} team chat</Link>}
                  <p className="text-sm text-slate-400">{activeGroup.members.length} members{activeGroup.description ? ` · ${activeGroup.description}` : ""}</p>
                </div>
                <div className="relative" onMouseLeave={() => setShowOptions(false)}>
                  <button type="button" className="btn btn-secondary icon-btn" aria-label="Group options" aria-expanded={showOptions} onClick={() => setShowOptions((value) => !value)}><FaEllipsisVertical /></button>
                  {showOptions && <div className="absolute right-0 top-full z-30 w-56 overflow-hidden rounded-xl border border-amber-400/25 bg-[#151116] p-1.5 shadow-2xl">
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={() => handleOption("info")}><FaCircleInfo /> Group Info</button>
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={() => handleOption("media")}><FaPhotoFilm /> Group Media</button>
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={() => handleOption("search")}><FaMagnifyingGlass /> Search Chat</button>
                    {canManageMembers && <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={handleClearChat}><FaTrash /> Clear Chat</button>}
                    {canManageMembers && <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={handleGroupLock}>{activeGroup.chatLocked ? <FaLockOpen /> : <FaLock />}{activeGroup.chatLocked ? "Unlock Group" : "Lock Group"}</button>}
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={handleReportChat}><FaFlag /> Report Chat</button>
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-rose-200 hover:bg-rose-400/10" onClick={handleLeaveGroup}><FaRightFromBracket /> Leave Group</button>
                  </div>}
                </div>
              </header>

              {activePanel && <div className="border-b border-white/10 p-4">
                <div className="mb-3 flex items-center justify-between"><h3 className="font-bold">{activePanel === "info" ? "Group Info" : activePanel === "media" ? "Group Media" : "Search chat"}</h3><button type="button" aria-label="Close panel" className="btn btn-secondary icon-btn" onClick={() => { setActivePanel(""); setSearchText(""); setMediaOnly(false); }}><FaXmark /></button></div>
                {activePanel === "info" && <><p className="text-sm text-slate-300">{activeGroup.description || "No group description."}</p><p className="mt-2 text-xs text-slate-400">Created by {activeGroup.createdBy?.name || "Group creator"} · {activeGroup.members.length} members</p><div className="mt-3 flex flex-wrap gap-2">{activeGroup.members.map((member) => <span key={member._id} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs">{member.name}{member._id === activeGroup.createdBy?._id ? " · Creator" : ""}</span>)}</div><div className="mt-3 flex flex-wrap gap-2">{canManageMembers && <button type="button" className="btn btn-secondary" onClick={() => setShowManageMembers((value) => !value)}>Manage members</button>}{canManageMembers && addableUsers.length > 0 && <button type="button" className="btn btn-secondary" onClick={() => setShowAddMembers((value) => !value)}><FaPlus /> Add members</button>}</div></>}
                {activePanel === "search" && <input autoFocus className="field" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search messages and members" />}
                {activePanel === "media" && <div className="flex max-h-64 flex-wrap gap-3 overflow-y-auto">{messages.flatMap((item) => (item.attachments || []).map((attachment) => <div key={`${item._id}-${attachment.url}`} className="max-w-48"><ChatMedia attachment={attachment} /></div>))}{!messages.some((item) => item.attachments?.length) && <p className="text-sm text-slate-400">No shared photos or videos yet.</p>}</div>}
              </div>}

              {activeGroup.chatLocked && <div className="border-b border-amber-300/20 bg-amber-300/10 px-4 py-2 text-sm text-amber-100">Chat locked by an admin. Only admins can send messages.</div>}

              {showManageMembers && canManageMembers && <div className="border-b border-white/10 p-4"><p className="mb-2 text-sm font-bold">Group members</p><div className="flex flex-wrap gap-2">{activeGroup.members.map((member) => <div key={member._id} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm"><span>{member.name}{member._id === activeGroup.createdBy?._id ? " · Creator" : ""}</span>{member._id !== activeGroup.createdBy?._id && <button type="button" className="text-xs text-rose-200 hover:text-rose-100" onClick={() => handleRemoveMember(member)}>Remove</button>}</div>)}</div></div>}

              {showAddMembers && (
                <form onSubmit={handleAddMembers} className="border-b border-white/10 p-4">
                  <p className="mb-2 text-sm font-bold">Select people to add</p>
                  <div className="mb-3 flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                    {addableUsers.map((user) => <label key={user._id} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm"><input type="checkbox" checked={membersToAdd.includes(user._id)} onChange={() => toggleSelection(setMembersToAdd, user._id)} />{user.name}</label>)}
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={!membersToAdd.length}>Add selected</button>
                </form>
              )}

      <div ref={messagesRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
                {visibleMessages.length === 0 ? <p className="py-8 text-center text-slate-400">{messages.length === 0 ? "This group is ready. Send the first message." : "No messages match this view."}</p> : visibleMessages.map((item) => {
                  const isMine = (item.sender?._id || item.sender) === currentUserId;
                  return <div key={item._id} className={`flex items-end gap-2 ${isMine ? "justify-end" : "justify-start"}`}>
                    {!isMine && <div className="mb-1 grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full border border-white/10 bg-slate-800 text-slate-300">
                      {item.sender?.photoURL ? <img src={item.sender.photoURL} alt={`${item.sender.name || "Member"} profile`} className="h-full w-full object-cover" /> : <FaUser />}
                    </div>}
                    <div className={`max-w-[80%] rounded-xl border px-4 py-3 ${isMine ? "border-cyan-300/30 bg-cyan-300/15" : "border-white/10 bg-white/5"}`}>
                      {!isMine && <p className="mb-1 text-xs font-bold text-cyan-200">{item.sender?.name || "Member"}</p>}
                      <p className="whitespace-pre-wrap leading-6">{item.message}</p>
                      {item.attachments?.map((attachment) => <ChatMedia key={attachment.url} attachment={attachment} />)}
                      <p className="mt-1 text-right text-[11px] text-slate-400">{timeLabel(item.createdAt)}</p>
                    </div>
                  </div>;
                })}
              </div>

              {(!activeGroup.chatLocked || canManageMembers) ? <form onSubmit={handleSend} className="flex flex-col gap-3 border-t border-white/10 p-4">
                {selectedFiles.length > 0 && <div className="flex w-full flex-wrap gap-2">{selectedFiles.map((file, index) => <span key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs">{file.name}<button type="button" onClick={() => setSelectedFiles((files) => files.filter((_, fileIndex) => fileIndex !== index))} aria-label={`Remove ${file.name}`}>×</button></span>)}</div>}
                <div className="flex w-full min-w-0 items-center gap-3">
                  <label className="btn btn-secondary icon-btn shrink-0 cursor-pointer" title="Attach photos or videos"><FaPaperclip /><input type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,video/mp4,video/webm,video/quicktime" multiple className="hidden" onChange={(event) => { setSelectedFiles(Array.from(event.target.files || []).slice(0, 4)); setError(event.target.files?.length > 4 ? "Attach up to 4 photos or videos." : ""); event.target.value = ""; }} /></label>
                  <input className="field w-auto min-w-0 flex-1" value={message} onChange={(event) => setMessage(event.target.value)} placeholder={`Message ${activeGroup.name}`} />
                  <button type="submit" className="btn btn-primary icon-btn shrink-0" title="Send message" disabled={sending || (!message.trim() && !selectedFiles.length)}>{sending ? "…" : <FaPaperPlane />}</button>
                </div>
              </form> : <div className="flex items-center gap-2 border-t border-white/10 p-4 text-sm text-amber-100"><FaLock /> An admin locked this chat. Only admins can send messages.</div>}
            </>
          )}
        </div>
      </section>

      {inboxMenu && (
        <div
          className="fixed z-[100] min-w-32 rounded-lg border border-white/15 bg-slate-900 p-1 shadow-2xl"
          style={{ left: Math.max(8, Math.min(inboxMenu.x, window.innerWidth - 150)), top: Math.max(8, Math.min(inboxMenu.y, window.innerHeight - 56)) }}
          onMouseLeave={() => setInboxMenu(null)}
          role="menu"
        >
          <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-rose-200 hover:bg-rose-400/10" onClick={() => handleDeleteGroupInboxItem(inboxMenu.group)}>
            <FaTrash /> Delete
          </button>
        </div>
      )}
    </div>
  );
}

export default Groups;
