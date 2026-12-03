import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FaArrowLeft, FaPaperPlane, FaPlus, FaUsers } from "react-icons/fa6";
import { addGroupMembers, createGroup, getGroupMessages, getGroups, sendGroupMessage } from "../api/groupApi";
import { getAllUsers } from "../api/userApi";
import { getCurrentUserId } from "../utils/session";
import socket, { connectSocket } from "../socket";

const timeLabel = (date) => date ? new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

function Groups() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const currentUserId = getCurrentUserId();
  const [groups, setGroups] = useState([]);
  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [groupName, setGroupName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [membersToAdd, setMembersToAdd] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [showAddMembers, setShowAddMembers] = useState(false);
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
    return availableUsers.filter((user) => !memberIds.has(user._id));
  }, [activeGroup, availableUsers]);
  const canManageMembers = Boolean(activeGroup?.admins?.some((admin) => admin._id === currentUserId));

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
    refreshGroups();
    getAllUsers().then(({ data }) => setUsers(data)).catch(() => {});
  }, [refreshGroups]);

  useEffect(() => {
    if (!groupId) {
      setMessages([]);
      return;
    }
    let live = true;
    getGroupMessages(groupId)
      .then(({ data }) => { if (live) setMessages(data.messages || []); })
      .catch((loadError) => { if (live) setError(loadError.response?.data?.message || "Could not load group messages."); });
    return () => { live = false; };
  }, [groupId]);

  useEffect(() => {
    if (!groupId || !messagesRef.current) return;
    messagesRef.current.scrollTo({ top: messagesRef.current.scrollHeight, behavior: "smooth" });
  }, [groupId, messages]);

  useEffect(() => {
    connectSocket();
    const handleGroupMessage = (nextMessage) => {
      setGroups((current) => current.map((group) => group._id === nextMessage.groupId
        ? { ...group, lastMessage: nextMessage.message, lastMessageAt: nextMessage.createdAt, lastMessageSender: nextMessage.sender }
        : group).sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0)));
      if (nextMessage.groupId === groupId) {
        setMessages((current) => current.some((item) => item._id === nextMessage._id) ? current : [...current, nextMessage]);
      }
    };
    const handleGroupUpdate = () => refreshGroups();
    socket.on("group_message", handleGroupMessage);
    socket.on("group_updated", handleGroupUpdate);
    return () => {
      socket.off("group_message", handleGroupMessage);
      socket.off("group_updated", handleGroupUpdate);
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

  const handleSend = async (event) => {
    event.preventDefault();
    if (!message.trim() || !groupId || sending) return;
    setSending(true);
    setError("");
    try {
      const { data } = await sendGroupMessage(groupId, message.trim());
      setMessages((current) => current.some((item) => item._id === data._id) ? current : [...current, data]);
      setMessage("");
    } catch (sendError) {
      setError(sendError.response?.data?.message || "Message could not be sent.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="page-shell page-wide">
      <div className="section-head">
        <div>
          <p className="eyebrow">FounderVerse groups</p>
          <h1 className="page-title">Group chats</h1>
          <p className="page-subtitle">Create a group, bring members together, and chat in one place.</p>
        </div>
        <Link to="/chat" className="btn btn-secondary"><FaArrowLeft /> Direct chats</Link>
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
              <Link key={group._id} to={`/groups/${group._id}`} className={`mb-2 block rounded-lg border p-3 transition ${groupId === group._id ? "border-cyan-300/50 bg-cyan-300/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>
                <p className="truncate font-bold">{group.name}</p>
                <p className="mt-1 truncate text-xs text-slate-400">{group.lastMessage || `${group.members.length} members`}</p>
              </Link>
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
                  <p className="text-sm text-slate-400">{activeGroup.members.length} members{activeGroup.description ? ` · ${activeGroup.description}` : ""}</p>
                </div>
                {canManageMembers && addableUsers.length > 0 && <button type="button" className="btn btn-secondary" onClick={() => setShowAddMembers((value) => !value)}><FaPlus /> Add members</button>}
              </header>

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
                {messages.length === 0 ? <p className="py-8 text-center text-slate-400">This group is ready. Send the first message.</p> : messages.map((item) => {
                  const isMine = (item.sender?._id || item.sender) === currentUserId;
                  return <div key={item._id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[80%] rounded-xl border px-4 py-3 ${isMine ? "border-cyan-300/30 bg-cyan-300/15" : "border-white/10 bg-white/5"}`}>
                      {!isMine && <p className="mb-1 text-xs font-bold text-cyan-200">{item.sender?.name || "Member"}</p>}
                      <p className="whitespace-pre-wrap leading-6">{item.message}</p>
                      <p className="mt-1 text-right text-[11px] text-slate-400">{timeLabel(item.createdAt)}</p>
                    </div>
                  </div>;
                })}
              </div>

              <form onSubmit={handleSend} className="flex gap-3 border-t border-white/10 p-4">
                <input className="field" value={message} onChange={(event) => setMessage(event.target.value)} placeholder={`Message ${activeGroup.name}`} />
                <button type="submit" className="btn btn-primary icon-btn" title="Send message" disabled={sending || !message.trim()}><FaPaperPlane /></button>
              </form>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export default Groups;
