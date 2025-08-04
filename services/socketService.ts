import { io, Socket } from 'socket.io-client';
import { ChatMessageEvent, CodeChangeEvent, Room, RoomJoinEvent, User } from '../types';

// Get the WebContainer hostname from the current URL
const hostname = window.location.hostname;
const isWebContainer = hostname.includes('webcontainer-api.io');

// Determine the socket URL based on the environment
const SOCKET_URL = isWebContainer
  ? `${window.location.protocol}//${hostname}`  // Use the WebContainer URL
  : 'http://localhost:3001';                    // Use localhost for local development

class SocketService {
  private socket: Socket | null = null;
  private connected: boolean = false;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 10;
  private initialReconnectDelay: number = 1000;
  private connectionTimeout: NodeJS.Timeout | null = null;

  async connect(): Promise<Socket> {
    // Check server health before attempting connection
    try {
      const healthCheck = await fetch(`${SOCKET_URL}/health`);
      if (!healthCheck.ok) {
        throw new Error('Server health check failed');
      }
    } catch (error) {
      console.error('Server health check failed:', error);
      throw new Error('Server unavailable');
    }

    return new Promise((resolve, reject) => {
      this.socket = io(SOCKET_URL, {
        transports: ['websocket', 'polling'],
        path: '/socket.io/',
        reconnectionAttempts: this.maxReconnectAttempts,
        reconnectionDelay: 3000,
        timeout: 30000,
        withCredentials: true,
        autoConnect: true,
        reconnection: true,
        forceNew: true,
        extraHeaders: {
          'Cache-Control': 'no-cache'
        }
      });

      // Set up connection timeout
      this.connectionTimeout = setTimeout(() => {
        if (!this.connected) {
          console.error('Socket connection timeout');
          this.cleanup();
          reject(new Error('Connection timeout'));
        }
      }, 30000);

      this.socket.on('connect', () => {
        this.clearConnectionTimeout();
        this.connected = true;
        this.reconnectAttempts = 0;
        console.log('Connected to socket server');
        resolve(this.socket as Socket);
      });

      this.socket.on('connect_error', (error) => {
        console.error('Socket connection error:', error);
        this.reconnectAttempts++;
        
        // Implement exponential backoff
        const delay = Math.min(
          this.initialReconnectDelay * Math.pow(2, this.reconnectAttempts),
          10000 // Max delay of 10 seconds
        );
        
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
          this.cleanup();
          reject(new Error('Maximum reconnection attempts reached'));
          return;
        }
        
        setTimeout(() => {
          if (!this.connected && this.socket) {
            console.log(`Attempting reconnection ${this.reconnectAttempts}...`);
            this.socket.connect();
          }
        }, delay);
      });

      this.socket.on('disconnect', (reason) => {
        console.log('Socket disconnected:', reason);
        this.connected = false;
        
        if (reason === 'io server disconnect' || reason === 'transport close') {
          setTimeout(() => {
            if (this.socket) {
              this.socket.connect();
            }
          }, 3000);
        }
      });

      this.socket.on('error', (error) => {
        console.error('Socket error:', error);
      });

      // Handle browser window focus/blur
      window.addEventListener('focus', () => {
        if (this.socket && !this.connected) {
          this.socket.connect();
        }
      });
    });
  }

  private cleanup(): void {
    this.clearConnectionTimeout();
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.connected = false;
    this.reconnectAttempts = 0;
  }

  private clearConnectionTimeout(): void {
    if (this.connectionTimeout) {
      clearTimeout(this.connectionTimeout);
      this.connectionTimeout = null;
    }
  }

  disconnect(): void {
    this.cleanup();
  }

  joinRoom(roomId: string, user: User): void {
    if (this.socket) {
      this.socket.emit('join_room', { roomId, user });
    }
  }

  leaveRoom(roomId: string, userId: string): void {
    if (this.socket) {
      this.socket.emit('leave_room', { roomId, userId });
    }
  }

  sendCodeChange(roomId: string, userId: string, code: string, language: string): void {
    if (this.socket) {
      this.socket.emit('code_change', { roomId, userId, code, language });
    }
  }

  sendChatMessage(messageEvent: ChatMessageEvent): void {
    if (this.socket) {
      this.socket.emit('chat_message', messageEvent);
    }
  }

  onCodeChange(callback: (data: CodeChangeEvent) => void): void {
    if (this.socket) {
      this.socket.on('code_change', callback);
    }
  }

  onUserJoin(callback: (data: { room: Room; user: User }) => void): void {
    if (this.socket) {
      this.socket.on('user_joined', callback);
    }
  }

  onUserLeave(callback: (data: { room: Room; userId: string }) => void): void {
    if (this.socket) {
      this.socket.on('user_left', callback);
    }
  }

  onChatMessage(callback: (data: ChatMessageEvent) => void): void {
    if (this.socket) {
      this.socket.on('chat_message', callback);
    }
  }

  removeAllListeners(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
    }
  }
}

export default new SocketService();