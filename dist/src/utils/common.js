"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = fetchUnreadMessages;
const prisma_1 = __importDefault(require("../prisma"));
async function fetchUnreadMessages(userId) {
    // Get all unread messages for the user (not sent by the user)
    const messages = await prisma_1.default.message.findMany({
        where: {
            chat: { members: { some: { userId } } },
            senderId: { not: userId },
            status: { in: ["SENT", "DELIVERED"] },
        },
        include: {
            sender: { select: { id: true, fullName: true, avatarUrl: true } },
            chat: { select: { id: true } },
        },
        orderBy: { createdAt: "desc" },
    });
    // Group by sender (friend)
    const grouped = {};
    messages.forEach((msg) => {
        if (!grouped[msg.senderId])
            grouped[msg.senderId] = [];
        grouped[msg.senderId].push(msg);
    });
    // Map to array for frontend
    const unreadArray = Object.keys(grouped).map((friendIdStr) => {
        const friendId = Number(friendIdStr);
        const msgs = grouped[friendId];
        return {
            friendId,
            chatId: msgs[0].chat.id,
            latestMessage: msgs[0].content || msgs[0].fileUrl || "",
            avatarUrl: msgs[0].sender.avatarUrl,
            fullName: msgs[0].sender.fullName,
            unreadCount: msgs.length,
            messages: msgs, // optional: send all messages if needed
        };
    });
    return unreadArray;
}
