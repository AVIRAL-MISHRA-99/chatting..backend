import express from "express";
import cors from "cors";
import friendsRoutes from "./routes/friends.routes";
import messagesRoutes from "./routes/messages.routes";
import userRoutes from "./routes/user.routes";

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/friends", friendsRoutes);
app.use("/api/messages", messagesRoutes);
app.use('/api/user', userRoutes);

export default app;