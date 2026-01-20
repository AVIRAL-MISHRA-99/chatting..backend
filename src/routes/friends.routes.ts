import { Router } from "express";
import { sendRequest, acceptRequest, listFriends } from "../controllers/friends.controller";

const router = Router();

router.post("/request", sendRequest);
router.post("/accept", acceptRequest);
router.get("/:userId", listFriends);

export default router;