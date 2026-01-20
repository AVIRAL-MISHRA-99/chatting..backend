import { Router } from "express";
import { getMessages } from "../controllers/messages.controller";

const router = Router();

router.get("/:userId/:friendId", getMessages);

export default router;