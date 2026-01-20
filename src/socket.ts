import { Server, Socket } from "socket.io";
import prisma from "./prisma";
import { v2 as cloudinary } from "cloudinary";
import fetchUnreadMessages from "./utils/common"

const unreadCounts = new Map<number, Map<number, number>>();
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME!,
  api_key: process.env.CLOUDINARY_API_KEY!,
  api_secret: process.env.CLOUDINARY_API_SECRET!,
});
// userId -> Set of socketIds
const userSockets = new Map<number, Set<string>>();

export default function registerSocketEvents(io: Server) {
  io.on("connection", (socket: Socket) => {
    console.log("✅ User connected:", socket.id);

    // --- User Online ---
    socket.on("userOnline", async (userId: number) => {
  socket.data.userId = userId;

  if (!userSockets.has(userId)) {
    userSockets.set(userId, new Set());
    await prisma.user.update({ where: { id: userId }, data: { isOnline: true } });
    io.emit("statusUpdate", { userId, isOnline: true });
  }

  userSockets.get(userId)!.add(socket.id);
  socket.join(`user_${userId}`);

  // ✅ Send grouped unread messages
  const unreadMessages = await fetchUnreadMessages(userId);
  io.to(`user_${userId}`).emit("unreadMessages", unreadMessages);

  // ✅ Also send per-friend count for sidebar
  unreadMessages.forEach((u) => {
    io.to(`user_${userId}`).emit("unreadCount", {
      chatId: u.chatId,
      friendId: u.friendId,
      count: u.unreadCount,
    });
  });
});

    // --- Handle Disconnect ---
    socket.on("disconnect", async () => {
      const userId = socket.data.userId;
      console.log("❌ Socket disconnected:", socket.id, "for user:", userId);

      if (!userId) return;

      const sockets = userSockets.get(userId);
      if (!sockets) return;

      sockets.delete(socket.id);

      if (sockets.size === 0) {
        userSockets.delete(userId);

        await prisma.user.update({
          where: { id: userId },
          data: { isOnline: false, lastSeen: new Date() },
        });

        io.emit("statusUpdate", { userId, isOnline: false });
        console.log(`👤 User ${userId} is now offline`);
      }
    });

    // --- Join Chat Room ---
    socket.on("joinChat", (chatId: number) => {
      socket.join(`chat_${chatId}`);
      console.log(`🔹 Socket ${socket.id} joined chat_${chatId}`);
    });

  socket.on("getFriends", async (userId: number, callback: (friends: any[]) => void) => {
  try {
    const friendships = await prisma.friendship.findMany({
      where: { OR: [{ userId }, { friendId: userId }] },
      include: {
        user: { select: { id: true, fullName: true, avatarUrl: true, isOnline: true, lastSeen: true } },
        friend: { select: { id: true, fullName: true, avatarUrl: true, isOnline: true, lastSeen: true } },
      },
    });

    const friendsMap = new Map<number, any>();

    for (const f of friendships) {
      const friendUser = f.userId === userId ? f.friend : f.user;

      // Avoid duplicates
      if (friendsMap.has(friendUser.id)) continue;

      // Find 1:1 chat
      const chat = await prisma.chat.findFirst({
        where: {
          isGroup: false,
          members: {
            every: { userId: { in: [userId, friendUser.id] } },
          },
        },
        include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } },
      });

      friendsMap.set(friendUser.id, {
        id: friendUser.id,
        fullName: friendUser.fullName,
        avatarUrl: friendUser.avatarUrl,
        isOnline: friendUser.isOnline,
        lastSeen: friendUser.lastSeen,
        chatId: chat?.id || null,
        lastMessageAt: chat?.messages?.[0]?.createdAt || null,
      });
    }

    // Convert map to array and sort by latest message
    const friendsWithChat = Array.from(friendsMap.values()).sort((a, b) => {
      const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return timeB - timeA;
    });

    callback(friendsWithChat);
  } catch (err) {
    console.error("❌ Failed to fetch friends:", err);
    callback([]);
  }
});

// --- Emit Friends Update ---
socket.on("updateFriends", async (userId: number) => {
  try {
    const friendships = await prisma.friendship.findMany({
      where: { OR: [{ userId }, { friendId: userId }] },
      include: {
        user: { select: { id: true, fullName: true, avatarUrl: true, isOnline: true, lastSeen: true } },
        friend: { select: { id: true, fullName: true, avatarUrl: true, isOnline: true, lastSeen: true } },
      },
    });

    const friendsWithChat = await Promise.all(
      friendships.map(async (f) => {
        const friendUser = f.userId === userId ? f.friend : f.user;

        const chat = await prisma.chat.findFirst({
          where: {
            isGroup: false,
            members: {
              every: { userId: { in: [userId, friendUser.id] } },
            },
          },
          include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } },
        });

        return {
          id: friendUser.id,
          fullName: friendUser.fullName,
          avatarUrl: friendUser.avatarUrl,
          isOnline: friendUser.isOnline,
          lastSeen: friendUser.lastSeen,
          chatId: chat?.id || null,
          lastMessageAt: chat?.messages?.[0]?.createdAt || null,
        };
      })
    );

    // Sort by latest message
    friendsWithChat.sort((a, b) => {
      const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return timeB - timeA;
    });

    io.to(`user_${userId}`).emit("friendsUpdated", friendsWithChat);
  } catch (err) {
    console.error("❌ Failed to update friends:", err);
  }
});

     // Server-side socket handler
socket.on("getProfile", async (userId: number, callback: (user: any) => void) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        bio: true,
        avatarUrl: true,
        isOnline: true,
        lastSeen: true,
        createdAt: true,
      },
    });

    callback(user || null); // send back user or null
  } catch (err) {
    console.error("❌ Failed to fetch profile:", err);
    callback(null);
  }
});

    socket.on("updateAboutMe", async (updatedUser: any) => {
      try {
        console.log(updatedUser)
        // Update user in DB
        const user = await prisma.user.update({
          where: { id: Number(updatedUser.id) },
          data: {
            fullName: updatedUser.fullName,
            bio: updatedUser.bio,
            avatarUrl: updatedUser.avatarUrl,
          },
        });

        // Emit to all clients that the user updated their profile
        io.emit("aboutMeUpdated", user);
        console.log(`Profile updated for user ${user.id}`);
      } catch (err) {
        console.error("❌ Failed to update About Me:", err);
      }
    });

    socket.on("disconnect", () => {
      console.log("⚡ User disconnected:", socket.id);
    });

    socket.on("updateProfile", async ({ userId, data }) => {
      try {
        let avatarUrl = data.avatarUrl;

        // If avatar is base64 or binary → upload to Cloudinary
        if (data.avatarFile) {
          const uploadRes = await cloudinary.uploader.upload(data.avatarFile, {
            folder: "chat-app/avatars",
            public_id: `user_${userId}`,
            overwrite: true,
          });
          avatarUrl = uploadRes.secure_url;
        }

        // Update DB
        const updatedUser = await prisma.user.update({
          where: { id: userId },
          data: {
            fullName: data.fullName,
            bio: data.bio,
            avatarUrl,
          },
          select: {
            id: true,
            fullName: true,
            bio: true,
            avatarUrl: true,
            isOnline: true,
            lastSeen: true,
          },
        });

        // Notify all clients
        io.emit("profileUpdated", updatedUser);
      } catch (err) {
        console.error("❌ Profile update failed:", err);
      }
    });

    // --- Send Message ---
socket.on(
  "sendMessage",
  async ({
    chatId,
    senderId,
    receiverId,
    content,
    fileUrl,
  }: {
    chatId?: number;
    senderId: number;
    receiverId: number;
    content?: string;
    fileUrl?: string;
  }) => {
    try {
      let chat;

      // If chatId is passed
      if (chatId) {
        chat = await prisma.chat.findUnique({
          where: { id: chatId },
          include: { members: true },
        });
        if (!chat) return socket.emit("errorMessage", { message: "Chat not found." });
      } else {
        // Check if friendship exists
        const friendship = await prisma.friendship.findFirst({
          where: {
            OR: [
              { userId: senderId, friendId: receiverId },
              { userId: receiverId, friendId: senderId },
            ],
          },
        });
        if (!friendship) {
          return socket.emit("errorMessage", { message: "You can only chat with friends." });
        }

        // Find strict 1-to-1 chat
        chat = await prisma.chat.findFirst({
          where: {
            isGroup: false,
            members: {
              some: { userId: senderId },
            },
            AND: {
              members: {
                some: { userId: receiverId },
              },
            },
          },
          include: { members: true },
        });

        // Extra safety: reject chats with >2 members
        if (chat && chat.members.length !== 2) {
          chat = null;
        }

        // Create chat if not exists
        if (!chat) {
          chat = await prisma.chat.create({
            data: {
              isGroup: false,
              members: { create: [{ userId: senderId }, { userId: receiverId }] },
            },
            include: { members: true },
          });
        }
      }

      // Save message
      const message = await prisma.message.create({
        data: { chatId: chat.id, senderId, content, fileUrl, status: "SENT" },
        include: { sender: { select: { id: true, fullName: true, avatarUrl: true } } },
      });

      // Send to members
      chat.members.forEach((member) => {
        io.to(`user_${member.userId}`).emit("newMessage", message);
      });

      // Unread count for receiver
for (const member of chat.members) {
  if (member.userId !== senderId) {
     const unreadMessages = await fetchUnreadMessages(member.userId);
      io.to(`user_${member.userId}`).emit("unreadMessages", unreadMessages);
      const countForSender = unreadMessages.find((u) => u.friendId === senderId)?.unreadCount || 0;

    io.to(`user_${member.userId}`).emit("unreadCount", {
      chatId: chat.id,
      friendId: senderId,
      count: countForSender,
    });
  }
}

      socket.emit("messageSaved", { chatId: chat.id, message });
    } catch (err) {
      console.error("❌ Failed to send message:", err);
      socket.emit("errorMessage", { message: "Failed to send message." });
    }
  }
);


// --- Mark Delivered ---
socket.on("markDelivered", async ({ messageId }) => {
  const msg = await prisma.message.update({
    where: { id: messageId },
    data: { status: "DELIVERED" },
    include: { chat: { include: { members: true } } },
  });

  // Update status for all members
  msg.chat.members.forEach((member) => {
    io.to(`user_${member.userId}`).emit("messageStatus", { messageId, status: "DELIVERED" });
  });

  // Update unread counts per member
  for (const member of msg.chat.members) {
    if (member.userId !== msg.senderId) {
      const unreadCount = await prisma.message.count({
        where: { chatId: msg.chat.id, senderId: msg.senderId, status: "SENT" },
      });
      io.to(`user_${member.userId}`).emit("unreadCount", {
        chatId: msg.chat.id,
        friendId: msg.senderId,
        count: unreadCount,
      });
    }
  }
});

// --- Mark Read ---
socket.on("markRead", async ({ chatId, readerId }) => {
  try {
    if (!chatId || !readerId) return;

    await prisma.message.updateMany({
      where: {
        chatId,
        senderId: { not: readerId },
        status: { not: "READ" },
      },
      data: { status: "READ" },
    });

    // Emit updated message status
    const updatedMessages = await prisma.message.findMany({
      where: { chatId, senderId: { not: readerId } },
    });
    updatedMessages.forEach((msg) =>
      io.to(`chat_${chatId}`).emit("messageStatus", { messageId: msg.id, status: "READ" })
    );

    // --- Update unread messages modal for the reader ---
    const unreadMessages = await fetchUnreadMessages(readerId);
    io.to(`user_${readerId}`).emit("unreadMessages", unreadMessages);

    // Update sidebar count for all senders in that chat
    const friendIds = [...new Set(updatedMessages.map((m) => m.senderId))];
    friendIds.forEach((fid) => {
      const count = unreadMessages.find((u) => u.friendId === fid)?.unreadCount || 0;
      io.to(`user_${readerId}`).emit("unreadCount", {
        chatId,
        friendId: fid,
        count,
      });
    });
  } catch (err) {
    console.error("❌ markRead error:", err);
  }
});

socket.on("blockUser", async ({ blockerId, blockedId }) => {
  try {
    await prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      update: {}, // do nothing if exists
      create: { blockerId, blockedId },
    });

    // Notify blocker
    socket.emit("userBlocked", { blockedId });

    // Notify blocked user
    const blockedSockets = userSockets.get(blockedId);
    if (blockedSockets) {
      blockedSockets.forEach((sockId) => {
        io.to(sockId).emit("youWereBlocked", { by: blockerId });
      });
    }

    console.log(`✅ User ${blockerId} blocked user ${blockedId}`);
  } catch (err) {
    console.error("❌ Block error:", err);
    socket.emit("errorBlocking", { message: "Could not block user" });
  }
});

    // --- Unblock user ---
    socket.on("unblockUser", async ({ blockerId, blockedId }) => {
  try {
    await prisma.userBlock.delete({
      where: { blockerId_blockedId: { blockerId, blockedId } },
    });

    // Notify blocker
    socket.emit("userUnblocked", { blockedId });

    // ✅ Notify the previously blocked user in real time
    const blockedUserSockets = userSockets.get(blockedId);
    if (blockedUserSockets) {
      blockedUserSockets.forEach((sockId) => {
        io.to(sockId).emit("youWereUnblocked", { by: blockerId });
      });
    }
  } catch (err) {
    console.error("❌ Unblock error:", err);
    socket.emit("errorUnblocking", { message: "Could not unblock user" });
  }
});

socket.on("checkBlocked", async ({ userId, friendId }) => {
  try {
    console.log("Checking block status:", { userId, friendId });

    // Did I block the friend?
    const iBlocked = await prisma.userBlock.findUnique({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: friendId } },
    });

    // Did the friend block me?
    const blockedYou = await prisma.userBlock.findUnique({
      where: { blockerId_blockedId: { blockerId: friendId, blockedId: userId } },
    });

    socket.emit("blockedStatus", {
      youBlocked: !!iBlocked,     // true if I blocked them
      blockedByFriend: !!blockedYou, // true if they blocked me
    });
  } catch (err) {
    console.error("❌ Error checking block:", err);
    socket.emit("blockedStatus", { youBlocked: false, blockedByFriend: false });
  }
});

socket.on("getBlockedUsers", async (userId: number, callback: (blockedUsers: any[]) => void) => {
  try {
    const blocked = await prisma.userBlock.findMany({
      where: { blockerId: userId },
      include: {
        blocked: {
          select: {
            id: true,
            fullName: true,
            avatarUrl: true,
            isOnline: true,
            lastSeen: true,
          },
        },
      },
    });

    // Format response (only blocked user info)
    const blockedUsers = blocked.map((b) => b.blocked);

    callback(blockedUsers);
  } catch (err) {
    console.error("❌ Failed to get blocked users:", err);
    callback([]);
  }
});

socket.on("getBlockedFriend", async (userId: number, callback: (blockedUsers: any[]) => void) => {
  try {
    const blocked = await prisma.userBlock.findMany({
      where: { blockedId: userId },
      include: {
        blocked: {
          select: {
            id: true,
            fullName: true,
            avatarUrl: true,
            isOnline: true,
            lastSeen: true,
          },
        },
      },
    });

    // Format response (only blocked user info)
    const blockedUsers = blocked.map((b) => b.blocked);

    callback(blockedUsers);
  } catch (err) {
    console.error("❌ Failed to get blocked users:", err);
    callback([]);
  }
});
    
socket.on(
      "addReaction",
      async ({
        messageId,
        userId,
        emoji,
      }: {
        messageId: number;
        userId: number;
        emoji: string;
      }) => {
        try {
          const existing = await prisma.messageReaction.findUnique({
            where: { messageId_userId: { messageId, userId } },
          });

          if (existing) {
            // Update emoji if user already reacted
            await prisma.messageReaction.update({
              where: { id: existing.id },
              data: { emoji, reactedAt: new Date() },
            });
          } else {
            // Add new reaction
            await prisma.messageReaction.create({
              data: { messageId, userId, emoji },
            });
          }

          const user = await prisma.user.findUnique({ where: { id: userId } });

          io.to(`chat_${(await prisma.message.findUnique({ where: { id: messageId } }))?.chatId}`)
            .emit("reactionAdded", { messageId, userId, emoji, user });
        } catch (err) {
          console.error("Error adding reaction:", err);
        }
      }
    );

    // -------------------- REMOVE REACTION --------------------
    socket.on(
      "removeReaction",
      async ({ messageId, userId }: { messageId: number; userId: number }) => {
        try {
          await prisma.messageReaction.deleteMany({
            where: { messageId, userId },
          });

          io.to(`chat_${(await prisma.message.findUnique({ where: { id: messageId } }))?.chatId}`)
            .emit("reactionRemoved", { messageId, userId });
        } catch (err) {
          console.error("Error removing reaction:", err);
        }
      }
    );

socket.on("deleteMessage", async ({ messageId, userId }, callback) => {
  try {
    // Add entry to DeletedMessage
    await prisma.deletedMessage.create({
      data: {
        messageId,
        userId,
      },
    });

    // Notify only the sender’s client (not the receiver)
    socket.emit("messageDeletedForMe", { messageId });

    callback({ success: true });
  } catch (err) {
    console.error("Delete message error:", err);
    callback({ success: false, error: "Could not delete message" });
  }
});

  // server-socket/src/socket.ts
socket.on("deleteAllMyChats", async ({ userId, chatId }) => {
  try {
    // 1. Get all messages in this chat
    const messages = await prisma.message.findMany({
      where: { chatId },
      select: { id: true },
    });

    const data = messages.map((msg) => ({
      messageId: msg.id,
      userId,
    }));

    // 2. Insert into DeletedMessage (ignore duplicates)
    await prisma.deletedMessage.createMany({
      data,
      skipDuplicates: true,
    });

    // 3. Emit confirmation back to user
    socket.emit("allChatsDeleted", { chatId, userId });
  } catch (err: any) {
    console.error("Error deleting all chats:", err);
    socket.emit("errorDeletingChats", { chatId, userId, error: err.message });
  }
});

socket.on(
  "deleteAllChats",
  async (data: { userId: number; friendId: number }, callback) => {
    try {
      const { userId, friendId } = data;

      // 1️⃣ Fetch all messages between current user and friend
      const messages = await prisma.message.findMany({
        where: {
          OR: [
            { senderId: userId, chat: { members: { some: { userId: friendId } } } },
            { senderId: friendId, chat: { members: { some: { userId } } } },
          ],
        },
        select: { id: true },
      });

      if (!messages.length) {
        return callback({ success: false, message: "No messages to delete" });
      }

      // 2️⃣ Create DeletedMessage entries for this user
      await prisma.deletedMessage.createMany({
        data: messages.map((msg) => ({
          messageId: msg.id,
          userId,
        })),
        skipDuplicates: true,
      });

      // 3️⃣ Emit real-time event to that user to clear messages in UI
      socket.to(`user_${userId}`).emit("deleteAllChats", { userId, friendId });

      // 4️⃣ Callback success
      callback({ success: true, message: "All chats deleted for you" });
    } catch (err) {
      console.error(err);
      callback({ success: false, message: "Failed to delete chats" });
    }
  }
);

    socket.on("typing", ({ to, from }: { to: number; from: number }) => {
      // Emit to the friend only
      io.to(`user_${to}`).emit("friendTyping", { from });
    });

    socket.on("stopTyping", ({ to, from }: { to: number; from: number }) => {
      io.to(`user_${to}`).emit("friendStopTyping", { from });
    });

    socket.on("toggleStarMessage", async ({ messageId, userId }) => {
      try {
        const existing = await prisma.starredMessage.findUnique({
          where: { userId_messageId: { userId, messageId } },
        });

        if (existing) {
          await prisma.starredMessage.delete({
            where: { userId_messageId: { userId, messageId } },
          });

          io.emit("messageUnstarred", { messageId, userId });
        } else {
          await prisma.starredMessage.create({
            data: { userId, messageId },
          });

          io.emit("messageStarred", { messageId, userId });
        }
      } catch (err) {
        console.error("Error toggling star:", err);
        socket.emit("error", { message: "Failed to toggle star" });
      }
    });

     socket.on("reportUser", async ({ reporterId, reportedId, reason }) => {
  try {
    // Check if the reporter has already reported this user
    const existingReport = await prisma.reportUser.findUnique({
      where: {
        reporterId_reportedId: {
          reporterId,
          reportedId,
        },
      },
    });

    if (existingReport) {
      // Already reported
      socket.emit("reportCreated", { success: false, error: "You have already reported this user." });
      return;
    }

    // Save new report in DB
    const report = await prisma.reportUser.create({
      data: {
        reporterId,
        reportedId,
        reason,
      },
    });

    // Emit back to reporter (confirmation)
    socket.emit("reportCreated", { success: true, report });

    // Optional: notify moderators/admins
    io.to("moderators").emit("newUserReport", { report });

    console.log(`User ${reporterId} reported ${reportedId}: ${reason}`);
  } catch (err) {
    console.error("Error reporting user:", err);
    socket.emit("reportCreated", { success: false, error: "Failed to report user" });
  }
});

socket.on("getStarredMessages", async ({ userId }) => {
  try {
    const starred = await prisma.starredMessage.findMany({
      where: { userId },
      include: { message: { include: { sender: true } } },
      orderBy: { starredAt: "desc" },
    });

    const messages = starred.map((s) => ({
      id: s.message.id,
      content: s.message.content,
      sender: {
        id: s.message.sender.id,
        fullName: s.message.sender.fullName,
        avatarUrl: s.message.sender.avatarUrl,
      },
      createdAt: s.message.createdAt,
    }));

    socket.emit("starredMessages", messages);
  } catch (err) {
    console.error("Failed to fetch starred messages:", err);
    socket.emit("starredMessages", []);
  }
});

    // Admin/moderator joins their room
    socket.on("joinModeratorRoom", () => {
      socket.join("moderators");
    });

     // ------------------- Start Call -------------------
socket.on("startCall", async ({ to, offer }) => {
  try {
    const receiverSockets = userSockets.get(to);
    if (receiverSockets?.size) {
      receiverSockets.forEach((sockId) => {
        io.to(sockId).emit("incomingCall", {
          from: socket.data.userId,
          offer,
          timestamp: Date.now(),
        });
      });
      console.log(`📞 Call started from ${socket.data.userId} → ${to}`);
    } else {
      console.log(`⚠️ User ${to} not online, cannot start call`);
      socket.emit("callRejected", { reason: "User offline" });
    }
  } catch (err) {
    console.error("Error in startCall:", err);
  }
});


// ------------------- Accept Call -------------------
socket.on("acceptCall", async ({ to, answer }) => {
  try {
    const callerSockets = userSockets.get(to);
    if (callerSockets?.size) {
      callerSockets.forEach((sockId) => {
        io.to(sockId).emit("callAccepted", {
          answer,
          timestamp: Date.now(),
        });
      });
      console.log(`✅ Call accepted by ${socket.data.userId} → notifying ${to}`);
    }
  } catch (err) {
    console.error("Error in acceptCall:", err);
  }
});


// ------------------- Reject Call -------------------
socket.on("rejectCall", async ({ to }) => {
  try {
    const callerSockets = userSockets.get(to);
    if (callerSockets?.size) {
      callerSockets.forEach((sockId) => {
        io.to(sockId).emit("callRejected", {
          from: socket.data.userId,
          timestamp: Date.now(),
        });
      });
      console.log(`❌ Call rejected by ${socket.data.userId} → notifying ${to}`);
    }
  } catch (err) {
    console.error("Error in rejectCall:", err);
  }
});


// ------------------- ICE Candidate Exchange -------------------
socket.on("iceCandidate", async ({ to, candidate }) => {
  try {
    if (!candidate) return;
    const receiverSockets = userSockets.get(to);
    if (receiverSockets?.size) {
      receiverSockets.forEach((sockId) => {
        io.to(sockId).emit("iceCandidate", {
          candidate,
          from: socket.data.userId,
        });
      });
    }
  } catch (err) {
    console.error("Error in iceCandidate:", err);
  }
});


// ------------------- End Call -------------------
socket.on("endCall", ({ to }) => {
  try {
    const receiverSockets = userSockets.get(to);
    if (receiverSockets?.size) {
      receiverSockets.forEach((sockId) => {
        io.to(sockId).emit("callEnded", {
          from: socket.data.userId,
          timestamp: Date.now(),
        });
      });
      console.log(`📴 Call ended by ${socket.data.userId} → notifying ${to}`);
    }
  } catch (err) {
    console.error("Error in endCall:", err);
  }
});

  socket.on("initiateVideoCall", ({ callerId, receiverId, callerName, callerAvatar }, callback) => {
  const receiverSet = userSockets.get(receiverId);
  if (receiverSet && receiverSet.size > 0) {
    receiverSet.forEach(socketId => {
      io.to(socketId).emit("incomingVideoCall", {
        callerId,
        callerName,
        callerAvatar,
        receiverId,
      });
    });
    callback?.({ success: true });
  } else {
    callback?.({ success: false, message: "Receiver not available" });
  }
});

// ===== ACCEPT VIDEO CALL =====
socket.on("acceptVideoCall", ({ callerId, receiverId }) => {
  const callerSet = userSockets.get(callerId);
  if (callerSet && callerSet.size > 0) {
    callerSet.forEach(socketId => {
      io.to(socketId).emit("videoCallAccepted", { callerId, receiverId });
    });
  }
});

// ===== REJECT VIDEO CALL =====
socket.on("rejectVideoCall", ({ callerId, receiverId }) => {
  const callerSet = userSockets.get(callerId);
  if (callerSet && callerSet.size > 0) {
    callerSet.forEach(socketId => {
      io.to(socketId).emit("videoCallRejected", { callerId, receiverId });
    });
  }
});

// ===== SIGNALING =====
socket.on("videoCallOffer", (data) => {
  const receiverSet = userSockets.get(data.to);
  if (receiverSet && receiverSet.size > 0) {
    receiverSet.forEach(socketId => io.to(socketId).emit("videoCallOffer", data));
  }
});

socket.on("videoCallAnswer", (data) => {
  const receiverSet = userSockets.get(data.to);
  if (receiverSet && receiverSet.size > 0) {
    receiverSet.forEach(socketId => io.to(socketId).emit("videoCallAnswer", data));
  }
});

socket.on("videoCallCandidate", (data) => {
  const receiverSet = userSockets.get(data.to);
  if (receiverSet && receiverSet.size > 0) {
    receiverSet.forEach(socketId => io.to(socketId).emit("videoCallCandidate", data));
  }
});

// ===== END CALL =====
socket.on("endVideoCall", ({ callerId, receiverId }) => {
  const callerSet = userSockets.get(callerId);
  const receiverSet = userSockets.get(receiverId);
  
  [callerSet, receiverSet].forEach(set => {
    if (set && set.size > 0) {
      set.forEach(socketId => io.to(socketId).emit("videoCallEnded"));
    }
  });
});

  socket.on("requestChatExport", async ({ userId, friendId }) => {
  try {
    // Find chat where both users are members
    const chat = await prisma.chat.findFirst({
      where: {
        isGroup: false,
        members: {
          every: {
            OR: [
              { userId: userId },
              { userId: friendId },
            ],
          },
        },
      },
      include: {
        messages: {
          include: {
            sender: {
              select: { id: true, fullName: true, email: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!chat) {
      socket.emit("receiveChatExport", {
        success: false,
        error: "No chat found between these users.",
      });
      return;
    }

    socket.emit("receiveChatExport", {
      success: true,
      messages: chat.messages.map((msg) => ({
        id: msg.id,
        senderId: msg.senderId,
        senderName: msg.sender.fullName,
        content: msg.content,
        createdAt: msg.createdAt,
      })),
    });
  } catch (err) {
    console.error("Chat export error:", err);
    socket.emit("receiveChatExport", {
      success: false,
      error: "Server error while fetching chat history.",
    });
  }
});


  });
}