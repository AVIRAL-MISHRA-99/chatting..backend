import { Request, Response } from "express";
import prisma from "../prisma";

export const getUserProfile = async (req: Request, res: Response) => {
  const id = Number(req.params.userId);
  if (!id) return res.status(400).json({ error: "Missing id" });

  try {
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        avatarUrl: true,
        bio: true,
        isOnline: true,
        lastSeen: true,
      },
    });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
};