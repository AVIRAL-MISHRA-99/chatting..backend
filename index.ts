import http from "http";
import { Server } from "socket.io";
import app from "./src/app";
import registerSocketEvents from "./src/socket";
import { PrismaClient } from "@prisma/client";

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
});

// socket.io handlers
registerSocketEvents(io);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
