"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const messages_controller_1 = require("../controllers/messages.controller");
const router = (0, express_1.Router)();
router.get("/:userId/:friendId", messages_controller_1.getMessages);
exports.default = router;
