"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendMessage = exports.getMessages = void 0;
const prisma_1 = __importDefault(require("../prisma"));
const getMessages = async (req, res) => {
    try {
        const { userId, friendId } = req.params;
        const uid = parseInt(userId);
        const fid = parseInt(friendId);
        console.log("Fetching messages for:", uid, fid);
        // 1️⃣ Find 1:1 chat between these two users
        const chat = await prisma_1.default.chat.findFirst({
            where: {
                isGroup: false,
                members: { some: { userId: uid } },
                AND: { members: { some: { userId: fid } } },
            },
            include: {
                messages: {
                    include: {
                        sender: { select: { id: true, fullName: true, avatarUrl: true } },
                        reactions: {
                            include: { user: { select: { id: true, fullName: true } } },
                        },
                        StarredMessage: {
                            select: { userId: true }, // ✅ include who starred it
                        },
                    },
                    orderBy: { createdAt: "asc" },
                },
            },
        });
        if (!chat)
            return res.json({ chat: null, messages: [] });
        // 2️⃣ Get deleted messages by this user
        const deletedMessages = await prisma_1.default.deletedMessage.findMany({
            where: { userId: uid },
            select: { messageId: true },
        });
        const deletedIds = deletedMessages.map((d) => d.messageId);
        // 3️⃣ Filter out deleted messages
        const messagesNotDeleted = chat.messages.filter((msg) => !deletedIds.includes(msg.id));
        // 4️⃣ Mark incoming messages as READ
        await prisma_1.default.message.updateMany({
            where: {
                chatId: chat.id,
                status: "SENT",
                NOT: { senderId: uid },
            },
            data: { status: "READ" },
        });
        // 5️⃣ Transform messages for frontend
        const messagesWithExtras = messagesNotDeleted.map((msg) => ({
            ...msg,
            reactions: msg.reactions?.map((r) => ({
                userId: r.userId,
                emoji: r.emoji,
                userName: r.user?.fullName || "Unknown",
            })),
            starredBy: msg.StarredMessage.map((s) => s.userId), // ⭐ who starred it
            isStarredByMe: msg.StarredMessage.some((s) => s.userId === uid), // ⭐ did I star it?
        }));
        // 6️⃣ Return data
        res.json({ chat, messages: messagesWithExtras });
    }
    catch (err) {
        console.error("❌ getMessages error:", err);
        res.status(500).json({ error: "Failed to fetch messages" });
    }
};
exports.getMessages = getMessages;
// ✅ Send a new message
const sendMessage = async (req, res) => {
    try {
        console.log(req.body);
        const { chatId, senderId, content, fileUrl } = req.body;
        const message = await prisma_1.default.message.create({
            data: {
                chatId,
                senderId,
                content,
                fileUrl,
            },
            include: { sender: true },
        });
        res.json(message);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to send message" });
    }
};
exports.sendMessage = sendMessage;
