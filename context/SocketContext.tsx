import React, { createContext, useContext, useEffect, useState } from 'react';
import { Socket } from 'socket.io-client';
import socketService from '../services/socketService';
import { User } from '../types';

interface SocketContextType {
  socket: Socket | null;
  connectSocket: () => Promise<void>;
  disconnectSocket: () => void;
  joinRoom: (roomId: string, user: User) => void;
  leaveRoom: (roomId: string, userId: string) => void;
  isConnected: boolean;
  error: string | null;
}

const SocketContext = createContext<SocketContextType>({
  socket: null,
  connectSocket: async () => {},
  disconnectSocket: () => {},
  joinRoom: () => {},
  leaveRoom: () => {},
  isConnected: false,
  error: null
});

export const useSocket = () => useContext(SocketContext);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const maxRetries = 3;

  useEffect(() => {
    return () => {
      disconnectSocket();
    };
  }, []);

  const connectSocket = async () => {
    try {
      setError(null);
      const socketInstance = await socketService.connect();
      setSocket(socketInstance);
      setIsConnected(true);
      setRetryCount(0);
    } catch (error) {
      console.error('Failed to connect to socket:', error);
      setError(error instanceof Error ? error.message : 'Failed to connect');
      setIsConnected(false);

      if (retryCount < maxRetries) {
        const delay = Math.min(1000 * Math.pow(2, retryCount), 10000);
        setTimeout(() => {
          setRetryCount(prev => prev + 1);
          connectSocket();
        }, delay);
      }
    }
  };

  const disconnectSocket = () => {
    socketService.disconnect();
    setSocket(null);
    setIsConnected(false);
    setError(null);
    setRetryCount(0);
  };

  const joinRoom = (roomId: string, user: User) => {
    if (!isConnected) {
      setError('Not connected to server');
      return;
    }
    socketService.joinRoom(roomId, user);
  };

  const leaveRoom = (roomId: string, userId: string) => {
    if (!isConnected) return;
    socketService.leaveRoom(roomId, userId);
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        connectSocket,
        disconnectSocket,
        joinRoom,
        leaveRoom,
        isConnected,
        error
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};