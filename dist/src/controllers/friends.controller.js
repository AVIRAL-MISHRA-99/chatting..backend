"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listPendingRequests = exports.listFriends = exports.rejectRequest = exports.acceptRequest = exports.sendRequest = void 0;
const prisma_1 = __importDefault(require("../prisma"));
// ✅ Send a friend request
const sendRequest = async (req, res) => {
    try {
        const { fromId, toId } = req.body;
        if (fromId === toId) {
            return res.status(400).json({ error: "You cannot send a request to yourself" });
        }
        // Check if request already exists
        const existing = await prisma_1.default.friendRequest.findFirst({
            where: {
                OR: [
                    { fromId, toId },
                    { fromId: toId, toId: fromId }, // avoid duplicates in reverse
                ],
                status: "PENDING",
            },
        });
        if (existing) {
            return res.status(400).json({ error: "Friend request already exists" });
        }
        const request = await prisma_1.default.friendRequest.create({
            data: { fromId, toId, status: "PENDING" },
        });
        res.json(request);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to send request" });
    }
};
exports.sendRequest = sendRequest;
// ✅ Accept a friend request
const acceptRequest = async (req, res) => {
    try {
        const { requestId } = req.body;
        const request = await prisma_1.default.friendRequest.update({
            where: { id: requestId },
            data: { status: "ACCEPTED" },
        });
        // Create friendships in both directions
        await prisma_1.default.friendship.createMany({
            data: [
                { userId: request.fromId, friendId: request.toId },
                { userId: request.toId, friendId: request.fromId },
            ],
            skipDuplicates: true, // ✅ prevents duplicate friendships
        });
        res.json({ message: "Friend request accepted", request });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to accept request" });
    }
};
exports.acceptRequest = acceptRequest;
// ✅ Reject a friend request
const rejectRequest = async (req, res) => {
    try {
        const { requestId } = req.body;
        const request = await prisma_1.default.friendRequest.update({
            where: { id: requestId },
            data: { status: "REJECTED" },
        });
        res.json({ message: "Friend request rejected", request });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to reject request" });
    }
};
exports.rejectRequest = rejectRequest;
// ✅ List friends of a user
const listFriends = async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        console.log(userId);
        const friends = await prisma_1.default.friendship.findMany({
            where: { userId },
            include: { friend: true },
        });
        res.json(friends.map((f) => f.friend));
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to fetch friends" });
    }
};
exports.listFriends = listFriends;
// ✅ List pending requests
const listPendingRequests = async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        const requests = await prisma_1.default.friendRequest.findMany({
            where: {
                toId: userId,
                status: "PENDING",
            },
            include: { from: true }, // assumes relation `from` exists in schema
        });
        res.json(requests);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to fetch pending requests" });
    }
};
exports.listPendingRequests = listPendingRequests;
