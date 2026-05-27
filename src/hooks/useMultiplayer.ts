import { useEffect, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';

export const useMultiplayer = () => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [players, setPlayers] = useState<any[]>([]);

  useEffect(() => {
    const newSocket = io();
    setSocket(newSocket);

    newSocket.on('currentPlayers', (playerList) => {
      setPlayers(playerList);
    });

    newSocket.on('playerJoin', (newPlayer) => {
      setPlayers((prev) => {
        if (prev.find(p => p.id === newPlayer.id)) return prev;
        return [...prev, newPlayer];
      });
    });

    newSocket.on('playerMove', (data) => {
      setPlayers((prev) =>
        prev.map((p) => (p.id === data.id ? { ...p, ...data } : p))
      );
    });

    newSocket.on('playerLeave', (id) => {
      setPlayers((prev) => prev.filter((p) => p.id !== id));
    });

    return () => {
      newSocket.close();
    };
  }, []);

  const emitMove = useCallback((position: [number, number, number], rotation: [number, number, number]) => {
    socket?.emit('move', { position, rotation });
  }, [socket]);

  const emitAttack = useCallback((type: string, data: any) => {
    socket?.emit('attack', { type, ...data });
  }, [socket]);

  return { socket, players, emitMove, emitAttack };
};
