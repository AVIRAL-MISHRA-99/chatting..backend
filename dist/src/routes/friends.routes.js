"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const friends_controller_1 = require("../controllers/friends.controller");
const router = (0, express_1.Router)();
router.post("/request", friends_controller_1.sendRequest);
router.post("/accept", friends_controller_1.acceptRequest);
router.get("/:userId", friends_controller_1.listFriends);
exports.default = router;
