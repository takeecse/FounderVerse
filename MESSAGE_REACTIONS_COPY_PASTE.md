# Message reactions: copy/paste guide

This guide shows the code to add for like, love, haha, and angry reactions. Paste each block into the indicated existing file.

## 1. `server/models/Chat.js`

Inside `chatSchema`, after the `isRead` property, add:

```js
    reactions: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        emoji: {
          type: String,
          enum: ["like", "love", "haha", "angry"],
          required: true,
        },
      },
    ],
```

## 2. `server/controllers/chatController.js`

Add this function before `getConversations`:

```js
const reactToMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { emoji } = req.body;
    const allowedEmojis = ["like", "love", "haha", "angry"];

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message" });
    }

    if (!allowedEmojis.includes(emoji)) {
      return res.status(400).json({ message: "Invalid reaction" });
    }

    const chat = await Chat.findOne({
      _id: messageId,
      $or: [{ sender: req.user.id }, { receiver: req.user.id }],
    });

    if (!chat) {
      return res.status(404).json({ message: "Message not found" });
    }

    const currentReaction = chat.reactions.find(
      (reaction) => reaction.user.toString() === req.user.id
    );

    if (currentReaction?.emoji === emoji) {
      chat.reactions = chat.reactions.filter(
        (reaction) => reaction.user.toString() !== req.user.id
      );
    } else if (currentReaction) {
      currentReaction.emoji = emoji;
    } else {
      chat.reactions.push({ user: req.user.id, emoji });
    }

    await chat.save();

    const payload = {
      messageId: chat._id.toString(),
      reactions: chat.reactions.map((reaction) => ({
        user: reaction.user.toString(),
        emoji: reaction.emoji,
      })),
    };

    const io = req.app.get("io");
    if (io) {
      io.to(`user:${chat.sender}`)
        .to(`user:${chat.receiver}`)
        .emit("message_reaction_updated", payload);
    }

    return res.json(payload);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};
```

In the `module.exports` object at the bottom, include `reactToMessage`:

```js
module.exports = {
  sendMessage,
  getConversation,
  getConversations,
  markConversationRead,
  reactToMessage,
};
```

## 3. `server/routes/chatRoutes.js`

Add `reactToMessage` to the controller import:

```js
const {
  sendMessage,
  getConversation,
  getConversations,
  markConversationRead,
  reactToMessage,
} = require("../controllers/chatController");
```

Add this route before the `/:userId` routes:

```js
router.put(
  "/message/:messageId/reaction",
  protect,
  reactToMessage
);
```

## 4. `client/src/api/chatApi.js`

Add this function at the bottom of the file:

```js
export const reactToMessage = (messageId, emoji) => {
  const token = localStorage.getItem("token");

  return axios.put(
    `${API}/message/${messageId}/reaction`,
    { emoji },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
};
```

## 5. `client/src/pages/Chat.jsx`

Add `reactToMessage` to the import from `../api/chatApi`:

```js
import {
  getConversation,
  getConversations,
  markConversationRead,
  reactToMessage,
  sendMessage,
} from "../api/chatApi";
```

After `const MESSAGE_PAGE_SIZE = 50;`, add:

```js
const REACTIONS = [
  { value: "like", label: "\u{1F44D}" },
  { value: "love", label: "\u2764\uFE0F" },
  { value: "haha", label: "\u{1F602}" },
  { value: "angry", label: "\u{1F620}" },
];
```

Inside `Chat`, after the state declarations, add this state and handler:

```js
const [reactingMessageId, setReactingMessageId] = useState(null);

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
  } catch (error) {
    alert(error.response?.data?.message || "Could not react to message");
  } finally {
    setReactingMessageId(null);
  }
};
```

Inside the existing socket `useEffect`, add this handler:

```js
const handleReactionUpdate = (data) => {
  setMessages((current) =>
    current.map((item) =>
      item._id === data.messageId
        ? { ...item, reactions: data.reactions }
        : item
    )
  );
};
```

Register it with the other socket listeners:

```js
socket.on("message_reaction_updated", handleReactionUpdate);
```

Remove it in the effect cleanup beside the other `socket.off` calls:

```js
socket.off("message_reaction_updated", handleReactionUpdate);
```

In the message rendering code, add this immediately after the paragraph that displays `{msg.message}`:

```jsx
<div className="mt-2 flex flex-wrap gap-1">
  {REACTIONS.map(({ value, label }) => {
    const reactions = msg.reactions || [];
    const count = reactions.filter(
      (reaction) => reaction.emoji === value
    ).length;
    const selected = reactions.some(
      (reaction) =>
        reaction.user === currentUserId && reaction.emoji === value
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
        className={`rounded-full border px-2 py-1 text-xs transition disabled:opacity-50 ${
          selected
            ? "border-cyan-300/60 bg-cyan-300/20"
            : "border-white/10 bg-white/5 hover:bg-white/10"
        }`}
      >
        {label}{count > 0 ? ` ${count}` : ""}
      </button>
    );
  })}
</div>
```

Each user has one reaction per message. Clicking a different reaction changes it; clicking the selected reaction again removes it. The Socket.IO event updates the other participant's open chat immediately.
