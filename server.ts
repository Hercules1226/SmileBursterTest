import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import path from "path";
import { createServer as createViteServer } from "vite";

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  const PORT = 3000;

  // Track players
  const players: Record<string, any> = {};

  io.on("connection", (socket) => {
    console.log(`User connected: ${socket.id}`);

    const randomColor = '#' + Math.floor(Math.random()*16777215).toString(16).padStart(6, '0');
    
    // Initial player state
    players[socket.id] = {
      id: socket.id,
      position: [0, 1, 0],
      rotation: [0, 0, 0],
      weaponType: 'lightning',
      color: randomColor,
    };

    // Notify others
    socket.broadcast.emit("playerJoin", players[socket.id]);
    
    // Send current players to new joiner
    socket.emit("currentPlayers", Object.values(players));

    socket.on("move", (data) => {
      if (players[socket.id]) {
        players[socket.id].position = data.position;
        players[socket.id].rotation = data.rotation;
        socket.broadcast.emit("playerMove", { id: socket.id, ...data });
      }
    });

    socket.on("attack", (data) => {
      // Broadcast attack events (bombs, lightnings, etc.)
      socket.broadcast.emit("remoteAttack", { playerId: socket.id, ...data });
    });

    socket.on("bossHp", (data) => {
      // Sync boss HP across all clients
      socket.broadcast.emit("syncBossHp", data);
    });

    socket.on("disconnect", () => {
      console.log(`User disconnected: ${socket.id}`);
      delete players[socket.id];
      io.emit("playerLeave", socket.id);
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
