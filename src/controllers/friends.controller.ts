import { Request, Response } from "express";
import prisma from "../prisma";

// ✅ Send a friend request
export const sendRequest = async (req: Request, res: Response) => {
  try {
    const { fromId, toId } = req.body;

    if (fromId === toId) {
      return res.status(400).json({ error: "You cannot send a request to yourself" });
    }

    // Check if request already exists
    const existing = await prisma.friendRequest.findFirst({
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

    const request = await prisma.friendRequest.create({
      data: { fromId, toId, status: "PENDING" },
    });

    res.json(request);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to send request" });
  }
};

// ✅ Accept a friend request
export const acceptRequest = async (req: Request, res: Response) => {
  try {
    const { requestId } = req.body;

    const request = await prisma.friendRequest.update({
      where: { id: requestId },
      data: { status: "ACCEPTED" },
    });

    // Create friendships in both directions
    await prisma.friendship.createMany({
      data: [
        { userId: request.fromId, friendId: request.toId },
        { userId: request.toId, friendId: request.fromId },
      ],
      skipDuplicates: true, // ✅ prevents duplicate friendships
    });

    res.json({ message: "Friend request accepted", request });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to accept request" });
  }
};

// ✅ Reject a friend request
export const rejectRequest = async (req: Request, res: Response) => {
  try {
    const { requestId } = req.body;

    const request = await prisma.friendRequest.update({
      where: { id: requestId },
      data: { status: "REJECTED" },
    });

    res.json({ message: "Friend request rejected", request });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to reject request" });
  }
};

// ✅ List friends of a user
export const listFriends = async (req: Request, res: Response) => {
  try {
    const userId = parseInt(req.params.userId);

    console.log(userId)

    const friends = await prisma.friendship.findMany({
      where: { userId },
      include: { friend: true }, 
    });

    res.json(friends.map((f: { friend: any; }) => f.friend));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch friends" });
  }
};

// ✅ List pending requests
export const listPendingRequests = async (req: Request, res: Response) => {
  try {
    const userId = parseInt(req.params.userId);

    const requests = await prisma.friendRequest.findMany({
      where: {
        toId: userId,
        status: "PENDING",
      },
      include: { from: true }, // assumes relation `from` exists in schema
    });

    res.json(requests);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch pending requests" });
  }
};
