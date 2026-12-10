import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getRoleLabel } from "../utils/roles";
import {
  FaArrowLeft,
  FaBan,
  FaBell,
  FaBellSlash,
  FaEllipsisVertical,
  FaMagnifyingGlass,
  FaPaperclip,
  FaPaperPlane,
  FaPhotoFilm,
  FaTrash,
  FaUser,
  FaUserPlus,
  FaUserGroup,
  FaUnlock,
  FaXmark,
} from "react-icons/fa6";
import socket, { connectSocket } from "../socket";
import {
  getConversation,
  getConversations,
  markConversationRead,
  reactToMessage,
  sendMessage,
  deleteMessage,
  forwardMessage,
  clearConversation,
} from "../api/chatApi";
import { addGroupMembers, getGroups } from "../api/groupApi";
import { blockUser, getUserById, unblockUser } from "../api/userApi";
import { getCurrentUserId } from "../utils/session";
import { uploadUserFiles } from "../api/uploadApi";
import ChatMedia from "../components/ChatMedia";

const timeLabel = (date) =>
  date
    ? new Date(date).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

const MESSAGE_PAGE_SIZE = 50;

const REACTIONS = [
  { value: "like", label: "👍" },
  { value: "love", label: "❤️" },
  { value: "haha", label: "😂" },
  { value: "angry", label: "😠" },
];

const normalizeConversationResponse = (data) => {
  if (Array.isArray(data)) {
    return {
      messages: data,
      hasMore: false,
      nextCursor: data[0]?.createdAt || null,
    };
  }

  return {
    messages: data.messages || [],
    hasMore: Boolean(data.hasMore),
    nextCursor: data.nextCursor || null,
  };
};

function Chat() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const currentUserId = getCurrentUserId();
  const hasActiveChat = Boolean(userId);
  const isSelfChat = hasActiveChat && currentUserId === userId;
  const messagesContainerRef = useRef(null);
  const shouldStickToBottomRef = useRef(true);

  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeUser, setActiveUser] = useState(null);
  const [conversationSearch, setConversationSearch] =
    useState("");
  const [inboxMenu, setInboxMenu] = useState(null);
  const [message, setMessage] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [uploadError, setUploadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] =
    useState(false);
  const [hasMoreMessages, setHasMoreMessages] =
    useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [sending, setSending] = useState(false);
  const [updatingBlock, setUpdatingBlock] = useState(false);
  const [reactingMessageId, setReactingMessageId] = useState(null);
  const [openMessageMenuId, setOpenMessageMenuId] = useState(null);
  const [forwardingMessage, setForwardingMessage] = useState(null);
  const [forwarding, setForwarding] = useState(false);
  const [openReactionDetailsMessageId, setOpenReactionDetailsMessageId] = useState(null);
  const [showChatOptions, setShowChatOptions] = useState(false);
  const [showChatMedia, setShowChatMedia] = useState(false);
  const [mutedChatIds, setMutedChatIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem("mutedChats") || "[]"); } catch { return []; }
  });
  const [showAddToGroups, setShowAddToGroups] = useState(false);
  const [availableGroups, setAvailableGroups] = useState([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [addingToGroups, setAddingToGroups] = useState(false);
  const activeChatMuted = mutedChatIds.includes(userId);
  const chatMedia = useMemo(() => messages.flatMap((item) => item.attachments || []), [messages]);

  const handleMuteChat = () => {
    const next = activeChatMuted ? mutedChatIds.filter((id) => id !== userId) : [...mutedChatIds, userId];
    setMutedChatIds(next);
    localStorage.setItem("mutedChats", JSON.stringify(next));
    setShowChatOptions(false);
    window.dispatchEvent(new Event("founderverse:chat-updated"));
  };

  useEffect(() => {
    queueMicrotask(() => {
      setShowChatOptions(false);
      setShowChatMedia(false);
      setInboxMenu(null);
    });
  }, [userId]);

  const handleClearConversation = async () => {
    if (!userId || !window.confirm(`Clear your chat history with ${activeUser?.name || "this person"}? This only clears it for you.`)) return;
    try {
      await clearConversation(userId);
      setMessages([]);
      setConversations((current) => current.filter((person) => person._id !== userId));
      setShowChatOptions(false);
      window.dispatchEvent(new Event("founderverse:chat-updated"));
    } catch (error) {
      alert(error.response?.data?.message || "Could not clear this chat.");
    }
  };

  const handleDeleteInboxConversation = async (person) => {
    setInboxMenu(null);
    try {
      await clearConversation(person._id);
      setConversations((current) => current.filter((item) => item._id !== person._id));
      if (userId === person._id) {
        setMessages([]);
        navigate("/chat");
      }
      window.dispatchEvent(new Event("founderverse:chat-updated"));
    } catch (error) {
      alert(error.response?.data?.message || "Could not delete this chat from your inbox.");
    }
  };

  const handleOpenAddToGroups = async () => {
    if (!activeUser) return;
    try {
      const { data } = await getGroups();
      setAvailableGroups(data.filter((group) => {
        const canAdd = group.startupId
          ? group.createdBy?._id === currentUserId && (group.startupId.founder?._id === activeUser._id || group.startupId.teamMembers?.some((member) => member._id === activeUser._id))
          : group.admins?.some((admin) => admin._id === currentUserId);
        return canAdd && !group.members.some((member) => member._id === activeUser._id);
      }));
      setSelectedGroupIds([]);
      setShowAddToGroups(true);
      setShowChatOptions(false);
    } catch (error) {
      alert(error.response?.data?.message || "Could not load your groups.");
    }
  };

  const handleAddToGroups = async () => {
    if (!activeUser || !selectedGroupIds.length) return;
    setAddingToGroups(true);
    try {
      await Promise.all(selectedGroupIds.map((groupId) => addGroupMembers(groupId, [activeUser._id])));
      setShowAddToGroups(false);
      setSelectedGroupIds([]);
      alert(`${activeUser.name} added to selected group${selectedGroupIds.length > 1 ? "s" : ""}.`);
    } catch (error) {
      alert(error.response?.data?.message || "Could not add this member to every selected group.");
    } finally {
      setAddingToGroups(false);
    }
  };

  const handleReact = async (messageId, emoji) => {
    try {
      setReactingMessageId(messageId);
      const { data } = await reactToMessage(messageId, emoji);

      setMessages((current) =>
        current.map((item) =>
          item._id === data.messageId
            ? { ...item, reactions: data.reactions }
            : item
        )
      );
      setOpenMessageMenuId(null);
    } catch (error) {
      alert(error.response?.data?.message || "Could not react to message");
    } finally {
      setReactingMessageId(null);
    }
  };

  const updateDeletedMessage = (data) => {
    setMessages((current) => current.map((item) => item._id === data.messageId
      ? { ...item, message: "", attachments: [], reactions: [], deletedBy: data.deletedBy, deletedAt: data.deletedAt }
      : item));
    setOpenMessageMenuId(null);
    getConversations().then(({ data: latest }) => setConversations(latest)).catch(() => {});
  };

  const handleDeleteMessage = async (messageId) => {
    try {
      const { data } = await deleteMessage(messageId);
      updateDeletedMessage(data);
    } catch (error) {
      alert(error.response?.data?.message || "Could not delete this message.");
    }
  };

  const handleForwardMessage = async (receiverId) => {
    if (!forwardingMessage) return;
    try {
      setForwarding(true);
      const { data } = await forwardMessage(forwardingMessage._id, receiverId);
      if (receiverId === userId) addMessage(data);
      const { data: updatedConversations } = await getConversations();
      setConversations(updatedConversations);
      setForwardingMessage(null);
      setOpenMessageMenuId(null);
    } catch (error) {
      alert(error.response?.data?.message || "Could not forward this message.");
    } finally {
      setForwarding(false);
    }
  };

  useEffect(() => {
    const closeMenu = (event) => {
      if (event.type === "keydown" && event.key === "Escape") {
        setOpenMessageMenuId(null);
        setForwardingMessage(null);
      } else if (event.type === "mousedown" && !event.target.closest("[data-message-actions]")) {
        setOpenMessageMenuId(null);
      }
    };
    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", closeMenu);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", closeMenu);
    };
  }, []);

  const conversationUsers = useMemo(() => {
    if (
      activeUser &&
      !conversations.some(
        (item) => item._id === activeUser._id
      )
    ) {
      return [activeUser, ...conversations];
    }

    return conversations;
  }, [activeUser, conversations]);

  const filteredConversationUsers = useMemo(() => {
    const query = conversationSearch.trim().toLowerCase();

    if (!query) {
      return conversationUsers;
    }

    return conversationUsers.filter((user) =>
      [
        user.name,
        user.email,
        getRoleLabel(user),
        user.lastMessage,
      ]
        .filter(Boolean)
        .some((value) =>
          value.toLowerCase().includes(query)
        )
    );
  }, [conversationSearch, conversationUsers]);

  const addMessage = useCallback((nextMessage) => {
    setMessages((prev) => {
      if (
        prev.some(
          (item) => item._id === nextMessage._id
        )
      ) {
        return prev;
      }

      return [...prev, nextMessage];
    });
  }, []);

  const updateConversationPreview = useCallback(
    (nextMessage, options = {}) => {
      const previewText = nextMessage.message || (nextMessage.attachments?.some((item) => item.contentType?.startsWith("video/")) ? "🎥 Video" : "📷 Photo");
      const peerId =
        nextMessage.sender === currentUserId
          ? nextMessage.receiver
          : nextMessage.sender;

      const shouldCountUnread =
        !options.markRead &&
        nextMessage.receiver === currentUserId &&
        nextMessage.sender !== currentUserId &&
        (!hasActiveChat || peerId !== userId);

      setConversations((prev) => {
        let matched = false;
        const next = prev.map((user) => {
          if (user._id !== peerId) {
            return user;
          }

          matched = true;

          return {
            ...user,
            lastMessage: previewText,
            lastMessageAt:
              nextMessage.createdAt || new Date().toISOString(),
            unreadCount: options.markRead
              ? 0
              : shouldCountUnread
                ? (user.unreadCount || 0) + 1
                : user.unreadCount || 0,
          };
        });

        if (
          !matched &&
          activeUser?._id === peerId
        ) {
          next.unshift({
            ...activeUser,
            lastMessage: previewText,
            lastMessageAt:
              nextMessage.createdAt || new Date().toISOString(),
            unreadCount: shouldCountUnread ? 1 : 0,
          });
        }

        return next.sort(
          (a, b) =>
            new Date(b.lastMessageAt || 0) -
            new Date(a.lastMessageAt || 0)
        );
      });
    },
    [
      activeUser,
      currentUserId,
      hasActiveChat,
      userId,
    ]
  );

  const loadChat = useCallback(
    async (options = {}) => {
      const showLoading = !options.silent;

      if (!hasActiveChat) {
        try {
          if (showLoading) {
            setLoading(true);
          }

          const conversationsRes =
            await getConversations();

          setMessages([]);
          setHasMoreMessages(false);
          setNextCursor(null);
          setConversations(conversationsRes.data);
          setActiveUser(null);
          window.dispatchEvent(
            new Event("founderverse:chat-updated")
          );
        } catch (error) {
          console.error(error);
        } finally {
          if (showLoading) {
            setLoading(false);
          }
        }

        return;
      }

      if (isSelfChat) {
        setMessages([]);
        setHasMoreMessages(false);
        setNextCursor(null);
        setActiveUser(null);
        setLoading(false);
        return;
      }

      try {
        if (showLoading) {
          setLoading(true);
        }

        shouldStickToBottomRef.current = true;
        const [conversationsRes, userRes] = await Promise.all([
          getConversations(),
          getUserById(userId),
        ]);

        setConversations(conversationsRes.data);
        setActiveUser(userRes.data);

        if (userRes.data.isBlockedByMe || userRes.data.hasBlockedMe) {
          setMessages([]);
          setHasMoreMessages(false);
          setNextCursor(null);
          return;
        }

        const messagesRes = await getConversation(userId, {
          limit: MESSAGE_PAGE_SIZE,
        });
        const payload = normalizeConversationResponse(messagesRes.data);

        setMessages(payload.messages);
        setHasMoreMessages(payload.hasMore);
        setNextCursor(payload.nextCursor);
        window.dispatchEvent(
          new Event("founderverse:chat-updated")
        );
      } catch (error) {
        if (error.response?.data?.code === "USER_BLOCKED") {
          setMessages([]);
          setHasMoreMessages(false);
          setNextCursor(null);
          setActiveUser((current) =>
            current ? { ...current, hasBlockedMe: true } : current
          );
          setLoading(false);
          return;
        }
        console.error(error);
      } finally {
        if (showLoading) {
          setLoading(false);
        }
      }
    },
    [userId, hasActiveChat, isSelfChat]
  );

  useEffect(() => {
    let active = true;

    Promise.resolve().then(() => {
      if (active) {
        loadChat();
      }
    });

    return () => {
      active = false;
    };
  }, [loadChat]);

  useEffect(() => {
    if (!hasActiveChat || isSelfChat) return;

    requestAnimationFrame(() => {
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: "smooth",
      });
    });
  }, [userId, hasActiveChat, isSelfChat]);

  useEffect(() => {
    if (isSelfChat || !currentUserId) return;

    connectSocket();

    const refreshAfterReconnect = () => {
      loadChat({
        silent: true,
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        connectSocket();
        refreshAfterReconnect();
      }
    };

    const handleReceive = (data) => {
      const belongsToCurrentChat =
        hasActiveChat &&
        ((data.sender === userId &&
          data.receiver === currentUserId) ||
          (data.sender === currentUserId &&
            data.receiver === userId));

      if (belongsToCurrentChat) {
        shouldStickToBottomRef.current = true;
        addMessage(data);
        updateConversationPreview(data, {
          markRead: data.receiver === currentUserId,
        });

        if (
          data.receiver === currentUserId &&
          data.sender !== currentUserId
        ) {
          markConversationRead(userId).catch((error) =>
            console.error(error)
          );
        }

        window.dispatchEvent(
          new Event("founderverse:chat-updated")
        );

        return;
      }

      getConversations()
        .then((res) => {
          setConversations(res.data);
          window.dispatchEvent(
            new Event("founderverse:chat-updated")
          );
        })
        .catch((error) => console.error(error));
    };

    const handleReadUpdate = (data) => {
      if (data?.conversationUserId) {
        setConversations((prev) =>
          prev.map((user) =>
            user._id === data.conversationUserId
              ? { ...user, unreadCount: 0 }
              : user
          )
        );
        window.dispatchEvent(
          new Event("founderverse:chat-updated")
        );
        return;
      }

      getConversations()
        .then((res) => {
          setConversations(res.data);
          window.dispatchEvent(
            new Event("founderverse:chat-updated")
          );
        })
        .catch((error) => console.error(error));
    };

    const handleReactionUpdate = (data) => {
      setMessages((current) =>
        current.map((item) =>
          item._id === data.messageId
            ? { ...item, reactions: data.reactions }
            : item
        )
      );
    };

    const handleMessageDeleted = (data) => {
      setMessages((current) => current.map((item) => item._id === data.messageId
        ? { ...item, message: "", attachments: [], reactions: [], deletedBy: data.deletedBy, deletedAt: data.deletedAt }
        : item));
      setOpenMessageMenuId(null);
    };

    const handleConversationCleared = (data) => {
      if (data.conversationUserId === userId) {
        setMessages([]);
        setConversations((current) => current.filter((person) => person._id !== userId));
      }
    };

    const handleBlockUpdate = (data) => {
      if (
        [data?.userA, data?.userB].includes(currentUserId) &&
        [data?.userA, data?.userB].includes(userId)
      ) {
        loadChat({ silent: true });
        window.dispatchEvent(
          new Event("founderverse:chat-updated")
        );
      }
    };

    socket.on("receive_message", handleReceive);
    socket.on("messages_read", handleReadUpdate);
    socket.on("message_reaction_updated", handleReactionUpdate);
    socket.on("message_deleted", handleMessageDeleted);
    socket.on("conversation_cleared", handleConversationCleared);
    socket.on("user:block-updated", handleBlockUpdate);
    socket.on("connect", refreshAfterReconnect);
    window.addEventListener("focus", refreshAfterReconnect);
    window.addEventListener("online", connectSocket);
    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    return () => {
      socket.off("receive_message", handleReceive);
      socket.off("messages_read", handleReadUpdate);
      socket.off("message_reaction_updated", handleReactionUpdate);
      socket.off("message_deleted", handleMessageDeleted);
      socket.off("conversation_cleared", handleConversationCleared);
      socket.off("user:block-updated", handleBlockUpdate);
      socket.off("connect", refreshAfterReconnect);
      window.removeEventListener("focus", refreshAfterReconnect);
      window.removeEventListener("online", connectSocket);
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
    };
  }, [
    addMessage,
    loadChat,
    updateConversationPreview,
    userId,
    currentUserId,
    hasActiveChat,
    isSelfChat,
  ]);

  useEffect(() => {
    if (!shouldStickToBottomRef.current) {
      shouldStickToBottomRef.current = true;
      return;
    }

    const messagesContainer = messagesContainerRef.current;
    if (!messagesContainer) return;

    requestAnimationFrame(() => {
      messagesContainer.scrollTo({
        top: messagesContainer.scrollHeight,
        behavior: "smooth",
      });
    });
  }, [messages]);

  const handleLoadOlder = async () => {
    if (
      !hasActiveChat ||
      !hasMoreMessages ||
      !nextCursor ||
      loadingOlder
    ) {
      return;
    }

    try {
      setLoadingOlder(true);
      shouldStickToBottomRef.current = false;

      const res = await getConversation(userId, {
        limit: MESSAGE_PAGE_SIZE,
        before: nextCursor,
      });
      const payload = normalizeConversationResponse(res.data);

      setMessages((current) => {
        const existingIds = new Set(
          current.map((item) => item._id)
        );

        return [
          ...payload.messages.filter(
            (item) => !existingIds.has(item._id)
          ),
          ...current,
        ];
      });
      setHasMoreMessages(payload.hasMore);
      setNextCursor(payload.nextCursor);
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();

    if (isSelfChat || !hasActiveChat) return;

    if (!message.trim() && !selectedFiles.length) return;

    try {
      setSending(true);
      setUploadError("");
      const uploads = selectedFiles.length
        ? await uploadUserFiles({
            files: selectedFiles,
            purpose: "chat",
            maxFiles: 4,
            maxFileSize: 50 * 1024 * 1024,
            allowedTypes: new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp", "video/mp4", "video/webm", "video/quicktime"]),
          })
        : [];
      const res = await sendMessage(
        userId,
        message.trim(),
        uploads.map(({ assetId }) => ({ assetId }))
      );

      shouldStickToBottomRef.current = true;
      addMessage(res.data);
      updateConversationPreview(res.data, {
        markRead: true,
      });
      setMessage("");
      setSelectedFiles([]);
      window.dispatchEvent(
        new Event("founderverse:chat-updated")
      );
    } catch (error) {
      setUploadError(error.message || error.response?.data?.message || "Message failed");
    } finally {
      setSending(false);
    }
  };

  const handleBlockToggle = async () => {
    if (!activeUser) return;

    try {
      setUpdatingBlock(true);

      if (activeUser.isBlockedByMe) {
        await unblockUser(activeUser._id);
        setActiveUser((current) => ({
          ...current,
          isBlockedByMe: false,
        }));
        window.dispatchEvent(
          new Event("founderverse:chat-updated")
        );
        await loadChat();
      } else {
        await blockUser(activeUser._id);
        setActiveUser((current) => ({
          ...current,
          isBlockedByMe: true,
        }));
        setMessages([]);
        setHasMoreMessages(false);
        setNextCursor(null);
        window.dispatchEvent(
          new Event("founderverse:chat-updated")
        );
      }
    } catch (error) {
      alert(
        error.response?.data?.message ||
          "Could not update this block."
      );
    } finally {
      setUpdatingBlock(false);
    }
  };

  return (
    <div
      className={`page-shell page-wide chat-shell ${
        hasActiveChat ? "active-chat-shell" : ""
      }`}
    >
      <div className="section-head chat-head">
        <div>
          <p className="eyebrow">Private chat</p>
          <h1 className="page-title">
            {activeUser?.name ||
              (hasActiveChat ? "Conversation" : "Chat")}
          </h1>
          <p className="page-subtitle">
            Keep founder conversations focused, secure, and
            connected to your FounderVerse account.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/groups" className="btn btn-primary">
            <FaUserGroup />
            Group Chats
          </Link>
          <Link
            to="/connections"
            className="btn btn-secondary"
          >
            <FaArrowLeft />
            Connections
          </Link>
        </div>
      </div>

      {isSelfChat ? (
        <section className="glass-panel p-8 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-lg border border-cyan-300/30 bg-cyan-300/10 text-2xl text-cyan-200">
            <FaUser />
          </div>
          <h2 className="mt-5 text-3xl font-black">
            You cannot message yourself
          </h2>
          <p className="mx-auto mt-3 max-w-xl leading-7 text-slate-400">
            This chat is for conversations with other founders.
            Update your profile instead, or choose a connection
            to message.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/profile" className="btn btn-primary">
              My Profile
            </Link>
            <Link
              to="/connections"
              className="btn btn-secondary"
            >
              Connections
            </Link>
          </div>
        </section>
      ) : (
        <section
          className={`chat-layout ${
            hasActiveChat
              ? "has-active-chat"
              : "no-active-chat"
          }`}
        >
          <aside className="chat-sidebar glass-panel flex min-h-0 flex-col overflow-hidden">
            <div className="border-b border-white/10 p-5">
              <h2 className="flex items-center gap-2 text-2xl font-black">
                <FaUserGroup className="text-cyan-200" />
                Conversations
              </h2>
              <label className="relative mt-4 block">
                <FaMagnifyingGlass className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={conversationSearch}
                  onChange={(e) =>
                    setConversationSearch(e.target.value)
                  }
                  placeholder="Search conversations..."
                  className="field field-with-icon"
                />
              </label>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {loading && conversationUsers.length === 0 ? (
                <p className="p-4 text-sm text-slate-400">
                  Loading conversations...
                </p>
              ) : conversationUsers.length === 0 ? (
                <p className="p-4 text-sm text-slate-400">
                  Start a chat from a founder profile or connection.
                </p>
              ) : filteredConversationUsers.length === 0 ? (
                <p className="p-4 text-sm text-slate-400">
                  No conversations match your search.
                </p>
              ) : (
                filteredConversationUsers.map((user) => (
                  <div
                    key={user._id}
                    className="relative mb-2"
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setInboxMenu({ id: user._id, x: event.clientX, y: event.clientY, person: user });
                    }}
                  >
                    <Link
                      to={`/chat/${user._id}`}
                      className={`flex items-center gap-3 rounded-lg border p-3 transition ${
                        userId === user._id
                          ? "border-cyan-300/50 bg-cyan-300/10"
                          : "border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/10"
                      }`}
                    >
                    <img
                      src={
                        user.photoURL ||
                        `https://ui-avatars.com/api/?name=${user.name}`
                      }
                      alt={user.name}
                      className="avatar h-11 w-11"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-black">
                        {user.name}
                      </p>
                      <p className="truncate text-xs text-slate-400">
                        {user.lastMessage ||
                          getRoleLabel(user)}
                      </p>
                    </div>
                    {user.unreadCount > 0 && !mutedChatIds.includes(user._id) && (
                      <span className="grid h-6 min-w-6 place-items-center rounded-full bg-rose-500 px-2 text-xs font-black text-white">
                        {user.unreadCount}
                      </span>
                    )}
                    </Link>
                  </div>
                ))
              )}
            </div>
          </aside>

          {hasActiveChat ? (
            <div className="chat-panel glass-panel flex h-full min-h-0 flex-col overflow-hidden">
              <header className="chat-panel-header flex items-center gap-4 border-b border-white/10 p-5">
                <Link
                  to="/chat"
                  className="chat-mobile-back btn btn-secondary icon-btn"
                  title="Back to conversations"
                >
                  <FaArrowLeft />
                </Link>
                <img
                  src={
                    activeUser?.photoURL ||
                    `https://ui-avatars.com/api/?name=${activeUser?.name || "Founder"}`
                  }
                  alt={activeUser?.name || "Founder"}
                  className="avatar h-12 w-12"
                />
                <div className="min-w-0">
                  <Link
                    to={`/founders/${activeUser?._id}`}
                    className="block truncate text-2xl font-black hover:text-cyan-200"
                  >
                    {activeUser?.name || "Founder"}
                  </Link>
                  <p className="truncate text-sm text-slate-400">
                    {activeUser ? getRoleLabel(activeUser) : "Collaborator"} -{" "}
                    {activeUser?.location || "Remote"}
                  </p>
                </div>
                {activeUser && <div className="relative ml-auto" onMouseLeave={() => setShowChatOptions(false)}>
                  <button type="button" onClick={() => setShowChatOptions((open) => !open)} aria-label="Chat options" aria-expanded={showChatOptions} className="btn btn-secondary icon-btn"><FaEllipsisVertical /></button>
                  {showChatOptions && <div className="absolute right-0 top-full z-40 w-56 overflow-hidden rounded-xl border border-amber-400/25 bg-[#151116] p-1.5 shadow-2xl">
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={() => { setShowChatMedia((open) => !open); setShowChatOptions(false); }}><FaPhotoFilm /> Media</button>
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={handleMuteChat}>{activeChatMuted ? <FaBell /> : <FaBellSlash />}{activeChatMuted ? "Unmute" : "Mute"}</button>
                    <button type="button" disabled={updatingBlock} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10 disabled:opacity-50" onClick={() => { setShowChatOptions(false); handleBlockToggle(); }}>{activeUser.isBlockedByMe ? <FaUnlock /> : <FaBan />}{activeUser.isBlockedByMe ? "Unblock" : "Block"}</button>
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={handleClearConversation}><FaTrash /> Clear Chat</button>
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-amber-400/10" onClick={handleOpenAddToGroups}><FaUserPlus /> Add to Groups</button>
                  </div>}
                </div>}
              </header>

              {activeUser && (activeUser.isBlockedByMe || activeUser.hasBlockedMe) && (
                <div className="border-b border-rose-300/20 bg-rose-300/5 px-5 py-3 text-sm text-rose-100">
                  {activeUser.isBlockedByMe
                    ? "You blocked this member. Unblock them to restore messaging."
                    : "This member has blocked you. You can no longer access this conversation."}
                </div>
              )}

              {showChatMedia && <div className="border-b border-white/10 p-4">
                <div className="mb-3 flex items-center justify-between"><h3 className="font-bold">Shared Media</h3><button type="button" aria-label="Close shared media" className="btn btn-secondary icon-btn" onClick={() => setShowChatMedia(false)}><FaXmark /></button></div>
                {chatMedia.length ? <div className="flex max-h-64 flex-wrap gap-3 overflow-y-auto">{chatMedia.map((attachment, index) => <div key={`${attachment.url}-${index}`} className="max-w-48"><ChatMedia attachment={attachment} /></div>)}</div> : <p className="text-sm text-slate-400">No shared photos or videos yet.</p>}
              </div>}

              <div
                ref={messagesContainerRef}
                className="chat-messages min-h-0 flex-1 overflow-y-auto p-5"
              >
                {loading ? (
                  <div className="flex h-full items-center justify-center text-slate-400">
                    Loading conversation...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center">
                    <div className="max-w-sm text-center">
                      <h3 className="text-2xl font-black">
                        Start the conversation
                      </h3>
                      <p className="mt-2 text-sm leading-6 text-slate-400">
                        Send a clear, specific note about what you
                        want to build or explore together.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {hasMoreMessages && (
                      <div className="flex justify-center">
                        <button
                          type="button"
                          onClick={handleLoadOlder}
                          disabled={loadingOlder}
                          className="btn btn-secondary"
                        >
                          {loadingOlder
                            ? "Loading..."
                            : "Load older messages"}
                        </button>
                      </div>
                    )}

                    {messages.map((msg) => {
                      const mine = msg.sender === currentUserId;
                      const menuIsOpen = openMessageMenuId === msg._id;
                      const isDeleted = Boolean(msg.deletedAt);
                      const reactionDetailsAreOpen =
                        openReactionDetailsMessageId === msg._id;
                      const messageReactions = msg.reactions || [];
                      const reactionGroups = messageReactions.reduce(
                        (groups, reaction) => {
                          groups[reaction.emoji] = (groups[reaction.emoji] || 0) + 1;
                          return groups;
                        },
                        {}
                      );

                      return (
                        <div
                          key={msg._id}
                          className={`flex items-end gap-2 ${mine ? "justify-end" : "justify-start"}`}
                          onContextMenu={(event) => {
                            event.preventDefault();
                            if (!isDeleted) setOpenMessageMenuId((current) => current === msg._id ? null : msg._id);
                          }}
                        >
                          {!mine && (
                            <div className="mb-1 grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full border border-white/10 bg-slate-800 text-slate-300">
                              {activeUser?.photoURL ? (
                                <img
                                  src={activeUser.photoURL}
                                  alt={`${activeUser.name || "User"} profile`}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <FaUser />
                              )}
                            </div>
                          )}
                          <div
                            className={`chat-bubble group relative max-w-[min(78%,620px)] rounded-lg border px-4 py-3 shadow-xl ${
                              mine
                                ? "border-cyan-300/30 bg-cyan-300/15"
                                : "border-white/10 bg-white/5"
                            } ${isDeleted ? "border-0 bg-transparent px-1 py-0 shadow-none" : ""}`}
                          >
                            {isDeleted ? (
                              <p className="text-xs italic text-slate-400">
                                {String(msg.deletedBy) === String(currentUserId) ? "You deleted a message" : "The chat has been deleted"}
                              </p>
                            ) : (
                              <>
                                {msg.isForwarded && <p className="mb-1 text-[11px] italic text-slate-400">Forwarded</p>}
                                {msg.message && <p className="whitespace-pre-wrap leading-7">{msg.message}</p>}
                                {msg.attachments?.map((attachment) => (
                                  <ChatMedia key={attachment.url} attachment={attachment} />
                                ))}
                              </>
                            )}

                            {!isDeleted && <div
                              data-message-actions
                              className={`absolute ${
                                mine ? "right-2" : "left-2"
                              } top-full z-20 mb-1 flex flex-col gap-1 rounded-lg border border-white/10 bg-slate-900 p-2 shadow-xl transition-opacity ${
                                menuIsOpen
                                  ? "visible opacity-100"
                                  : "invisible opacity-0"
                              }`}
                              onClick={(event) => event.stopPropagation()}
                              onContextMenu={(event) => event.stopPropagation()}
                            >
                              <div className="flex gap-1">
                              {REACTIONS.map(({ value, label }) => {
                                const reactions = msg.reactions || [];
                                const count = reactions.filter(
                                  (reaction) => reaction.emoji === value
                                ).length;
                                const selected = reactions.some(
                                  (reaction) =>
                                    reaction.user === currentUserId &&
                                    reaction.emoji === value
                                );

                                return (
                                  <button
                                    key={value}
                                    type="button"
                                    onClick={() => handleReact(msg._id, value)}
                                    disabled={reactingMessageId === msg._id}
                                    aria-label={`${value} reaction${count ? `, ${count}` : ""}`}
                                    aria-pressed={selected}
                                    title={value}
                                    className={`rounded-full px-2 py-1 text-sm transition hover:bg-white/10 disabled:opacity-50 ${
                                      selected
                                        ? "bg-cyan-300/20"
                                        : ""
                                    }`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                              </div>
                              <div className="flex gap-2 border-t border-white/10 pt-1">
                                {mine && <button type="button" className="rounded px-2 py-1 text-xs text-rose-200 hover:bg-white/10" onClick={() => handleDeleteMessage(msg._id)}>Delete</button>}
                                <button type="button" className="rounded px-2 py-1 text-xs text-slate-200 hover:bg-white/10" onClick={() => { setForwardingMessage(msg); setOpenMessageMenuId(null); }}>Forward</button>
                              </div>
                            </div>}

                            {messageReactions.length > 0 && (
                              <div
                                className="relative mt-2"
                                onMouseLeave={() =>
                                  setOpenReactionDetailsMessageId((current) =>
                                    current === msg._id ? null : current
                                  )
                                }
                              >
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setOpenReactionDetailsMessageId((current) =>
                                      current === msg._id ? null : msg._id
                                    );
                                  }}
                                  aria-label={`Show who reacted to this message (${messageReactions.length} reactions)`}
                                  aria-expanded={reactionDetailsAreOpen}
                                  className="flex items-center rounded-full py-1 pr-2 transition hover:brightness-125"
                                >
                                  {Object.entries(reactionGroups).map(([emoji, count], index) => {
                                    const reactionInfo = REACTIONS.find(
                                      (item) => item.value === emoji
                                    );
                                    if (!reactionInfo) return null;

                                    return (
                                      <span
                                        key={emoji}
                                        className={`relative grid h-8 min-w-8 place-items-center rounded-full border border-white/20 bg-slate-800 px-1 text-sm shadow ${index ? "-ml-2" : ""}`}
                                        style={{ zIndex: Object.keys(reactionGroups).length - index }}
                                      >
                                        {reactionInfo.label}
                                        {count > 1 && (
                                          <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-cyan-500 px-1 text-[9px] font-bold text-white">
                                            {count}
                                          </span>
                                        )}
                                      </span>
                                    );
                                  })}
                                </button>

                                {reactionDetailsAreOpen && (
                                  <div className="absolute left-0 top-full z-30 mt-1 min-w-44 rounded-lg border border-white/15 bg-slate-900 p-2 shadow-xl">
                                    {messageReactions.map((reaction, index) => {
                                      const reactionInfo = REACTIONS.find(
                                        (item) => item.value === reaction.emoji
                                      );
                                      const reactorName =
                                        String(reaction.user) === String(currentUserId)
                                          ? "You"
                                          : activeUser?.name || "Other user";

                                      return (
                                        <div
                                          key={`${reaction.user}-${reaction.emoji}-${index}`}
                                          className="flex items-center gap-2 rounded px-2 py-1 text-sm"
                                        >
                                          <span>{reactionInfo?.label || "🙂"}</span>
                                          <span>{reactorName}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}

                            {!isDeleted && <p className="mt-2 text-right text-[11px] font-bold text-slate-500">{timeLabel(msg.createdAt)}</p>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {activeUser && !activeUser.isBlockedByMe && !activeUser.hasBlockedMe ? (
                <form
                  onSubmit={handleSend}
                  className="chat-composer border-t border-white/10 p-4"
                >
                  {selectedFiles.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-2">
                      {selectedFiles.map((file, index) => (
                        <span key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs">
                          {file.name}
                      <button type="button" onClick={() => setSelectedFiles((files) => files.filter((_, fileIndex) => fileIndex !== index))} aria-label={`Remove ${file.name}`}>×</button>
                        </span>
                      ))}
                    </div>
                  )}
                  {uploadError && <p role="alert" className="mb-2 text-sm text-rose-200">{uploadError}</p>}
                  <div className="flex gap-3">
                    <label className="btn btn-secondary icon-btn cursor-pointer" title="Attach photos or videos">
                      <FaPaperclip />
                      <input type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,video/mp4,video/webm,video/quicktime" multiple className="hidden" onChange={(event) => { setSelectedFiles(Array.from(event.target.files || []).slice(0, 4)); setUploadError(event.target.files?.length > 4 ? "Attach up to 4 photos or videos." : ""); event.target.value = ""; }} />
                    </label>
                    <input
                      value={message}
                      onChange={(e) =>
                        setMessage(e.target.value)
                      }
                      placeholder="Type a focused message..."
                      className="field"
                    />
                    <button
                      type="submit"
                      disabled={sending || (!message.trim() && !selectedFiles.length)}
                      className="btn btn-primary icon-btn"
                      title="Send message"
                    >
                      {sending ? "…" : <FaPaperPlane />}
                    </button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : (
            <div className="chat-empty-panel glass-panel flex h-full min-h-0 items-center justify-center p-6 text-center">
              <div className="max-w-sm">
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-lg border border-cyan-300/30 bg-cyan-300/10 text-2xl text-cyan-200">
                  <FaUserGroup />
                </div>
                <h2 className="mt-5 text-3xl font-black">
                  Choose a conversation
                </h2>
                <p className="mt-3 leading-7 text-slate-400">
                  Select an existing chat, or start one from a founder
                  profile or connection.
                </p>
                <Link
                  to="/connections"
                  className="btn btn-primary mt-6"
                >
                  Connections
                </Link>
              </div>
            </div>
          )}
        </section>
      )}

      {inboxMenu && (
        <div
          className="fixed z-[100] min-w-32 rounded-lg border border-white/15 bg-slate-900 p-1 shadow-2xl"
          style={{ left: Math.max(8, Math.min(inboxMenu.x, window.innerWidth - 150)), top: Math.max(8, Math.min(inboxMenu.y, window.innerHeight - 56)) }}
          onMouseLeave={() => setInboxMenu(null)}
          role="menu"
        >
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-rose-200 hover:bg-rose-400/10"
            onClick={() => handleDeleteInboxConversation(inboxMenu.person)}
          >
            <FaTrash /> Delete
          </button>
        </div>
      )}
      {forwardingMessage && (
        <div className="fixed inset-0 z-[1500] grid place-items-center bg-black/75 p-4" onClick={() => !forwarding && setForwardingMessage(null)}>
          <section className="glass-panel w-full max-w-md p-5" role="dialog" aria-modal="true" aria-label="Forward message" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Forward message</h2>
              <button type="button" className="rounded px-2 py-1 text-slate-300 hover:bg-white/10" onClick={() => setForwardingMessage(null)} disabled={forwarding}>Close</button>
            </div>
            <p className="mb-3 line-clamp-2 rounded-lg bg-white/5 p-3 text-sm text-slate-300">{forwardingMessage.message || (forwardingMessage.attachments?.some((item) => item.contentType?.startsWith("video/")) ? "Video" : "Photo")}</p>
            <p className="mb-2 text-sm text-slate-400">Choose a chat:</p>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {conversationUsers.filter((person) => person._id !== currentUserId).map((person) => (
                <button key={person._id} type="button" className="flex w-full items-center justify-between rounded-lg border border-white/10 p-3 text-left hover:bg-white/10 disabled:opacity-50" onClick={() => handleForwardMessage(person._id)} disabled={forwarding}>
                  <span>{person.name}</span>
                  <span className="text-xs text-cyan-200">{forwarding ? "Forwarding…" : "Forward"}</span>
                </button>
              ))}
              {!conversationUsers.some((person) => person._id !== currentUserId) && <p className="py-4 text-center text-sm text-slate-400">Start another chat before forwarding a message.</p>}
            </div>
          </section>
        </div>
      )}
      {showAddToGroups && <div className="fixed inset-0 z-[1400] grid place-items-center bg-black/75 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !addingToGroups) setShowAddToGroups(false); }}>
        <section className="glass-panel w-full max-w-md p-5" role="dialog" aria-modal="true" aria-label="Add member to groups">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">Add {activeUser?.name} to Groups</h2><button type="button" className="btn btn-secondary icon-btn" aria-label="Close" onClick={() => setShowAddToGroups(false)} disabled={addingToGroups}><FaXmark /></button></div>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {availableGroups.map((group) => <label key={group._id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 p-3 hover:bg-white/5"><input type="checkbox" checked={selectedGroupIds.includes(group._id)} onChange={() => setSelectedGroupIds((current) => current.includes(group._id) ? current.filter((id) => id !== group._id) : [...current, group._id])} /><span className="min-w-0 flex-1 truncate">{group.name}</span><span className="text-xs text-slate-400">{group.members.length} members</span></label>)}
            {!availableGroups.length && <p className="py-6 text-center text-sm text-slate-400">There are no groups you can add this person to.</p>}
          </div>
          <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={() => setShowAddToGroups(false)} disabled={addingToGroups}>Cancel</button><button type="button" className="btn btn-primary" onClick={handleAddToGroups} disabled={addingToGroups || !selectedGroupIds.length}>{addingToGroups ? "Adding…" : "Add to selected"}</button></div>
        </section>
      </div>}
    </div>
  );
}

export default Chat;
