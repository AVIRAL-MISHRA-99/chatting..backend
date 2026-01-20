import { createClient } from "redis";

export const redisClient = createClient({
  username: "default",
  password: process.env.REDIS_PASSWORD,
  socket: {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: Number(process.env.REDIS_PORT) || 6379,
    reconnectStrategy: (retries) => {
      if (retries > 10) {
        console.error("Redis reconnect failed after 10 tries.");
        return new Error("Redis reconnect failed");
      }
      console.warn(`Redis reconnect attempt #${retries}`);
      return Math.min(retries * 100, 3000); // exponential backoff
    },
  },
});

// Handle events
redisClient.on("connect", () => {
  console.log("🔌 Redis client connected");
});

redisClient.on("ready", () => {
  console.log("✅ Redis client ready to use");
});

redisClient.on("error", (err) => {
  console.error("❌ Redis Client Error:", err);
});

redisClient.on("end", () => {
  console.log("🔴 Redis connection closed");
});

// Initialize connection
(async () => {
  try {
    await redisClient.connect();
  } catch (err) {
    console.error("🚨 Failed to connect to Redis:", err);
  }
})();