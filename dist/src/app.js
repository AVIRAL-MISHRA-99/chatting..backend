"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const friends_routes_1 = __importDefault(require("./routes/friends.routes"));
const messages_routes_1 = __importDefault(require("./routes/messages.routes"));
const app = (0, express_1.default)();
app.use((0, cors_1.default)());
app.use(express_1.default.json());
app.use("/api/friends", friends_routes_1.default);
app.use("/api/messages", messages_routes_1.default);
exports.default = app;
