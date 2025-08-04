import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import pkg from 'y-websocket';

const { setupWSConnection } = pkg;

const app = express();
const httpServer = createServer(app);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Enable CORS with more specific configuration
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  credentials: true,
  optionsSuccessStatus: 204
}));

// Initialize Socket.IO with improved configuration
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization']
  },
  transports: ['websocket', 'polling'],
  path: '/socket.io/',
  pingTimeout: 60000,
  pingInterval: 25000,
  connectTimeout: 30000,
  maxHttpBufferSize: 1e8,
  allowEIO3: true
});

// Yjs WebSocket setup with error handling
const wss = new WebSocketServer({ 
  noServer: true,
  clientTracking: true,
  perMessageDeflate: false
});

httpServer.on('upgrade', (req, socket, head) => {
  const pathname = new URL(req.url, `http://${req.headers.host}`).pathname;

  if (pathname.startsWith('/collaboration')) {
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', (error) => {
        console.error('WebSocket error:', error);
      });
      
      setupWSConnection(ws, req, { 
        gc: true,
        pingTimeout: 30000,
        gcTimeout: 50000
      });
    });
  } else {
    socket.destroy();
  }
});

// In-memory data stores
const rooms = new Map();
const outputs = new Map();

// Code execution with improved error handling
const executeCode = async (code, language) => {
  try {
    let output = '';

    switch (language) {
      case 'javascript':
        try {
          const context = {
            console: {
              log: (...args) => {
                output += args.map(arg => {
                  if (arg === undefined) return 'undefined';
                  if (arg === null) return 'null';
                  if (typeof arg === 'object') {
                    try {
                      return JSON.stringify(arg, null, 2);
                    } catch (e) {
                      return String(arg);
                    }
                  }
                  return String(arg);
                }).join(' ') + '\n';
              },
              error: (...args) => {
                output += 'Error: ' + args.map(arg => {
                  if (arg instanceof Error) {
                    return arg.message;
                  }
                  return typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg);
                }).join(' ') + '\n';
              },
              warn: (...args) => {
                output += 'Warning: ' + args.map(arg => 
                  typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)
                ).join(' ') + '\n';
              }
            },
            setTimeout,
            clearTimeout,
            setInterval,
            clearInterval,
            Promise,
            Array,
            Object,
            String,
            Number,
            Boolean,
            Date,
            Math,
            JSON,
            Error
          };

          const wrappedCode = `
            (async () => {
              try {
                ${code}
              } catch (e) {
                console.error(e);
              }
            })()
          `;

          const fn = new Function(...Object.keys(context), wrappedCode);
          await fn(...Object.values(context));

          return {
            success: true,
            result: output || 'Code executed successfully (no output)',
            error: null
          };
        } catch (e) {
          return {
            success: false,
            result: '',
            error: e.message
          };
        }

      case 'python':
        return { success: true, result: 'Python execution simulation:\n' + code, error: null };

      default:
        return { success: true, result: `Execution simulation for ${language}:\n${code}`, error: null };
    }
  } catch (error) {
    return { success: false, result: '', error: error.message };
  }
};

// Socket.IO event handlers with improved error handling
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('join_room', ({ roomId, user }) => {
    socket.join(roomId);

    if (!rooms.has(roomId)) {
      rooms.set(roomId, {
        users: [],
        code: '',
        language: 'javascript',
        cursors: new Map(),
        history: []
      });
      outputs.set(roomId, []);
    }

    const room = rooms.get(roomId);
    room.users.push({ ...user, socketId: socket.id });
    room.cursors.set(user.id, { line: 0, column: 0 });

    io.to(roomId).emit('user_joined', {
      room: {
        ...room,
        id: roomId,
        cursors: Array.from(room.cursors.entries())
      },
      user
    });

    socket.emit('output_state', {
      roomId,
      outputs: outputs.get(roomId)
    });
  });

  socket.on('cursor_update', ({ roomId, userId, position }) => {
    const room = rooms.get(roomId);
    if (room) {
      room.cursors.set(userId, position);
      socket.to(roomId).emit('cursor_update', { userId, position });
    }
  });

  socket.on('execute_code', async ({ roomId, code, language }) => {
    try {
      const { success, result, error } = await executeCode(code, language);

      const output = {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        code,
        language,
        result: result || '',
        error,
        success
      };

      const roomOutputs = outputs.get(roomId) || [];
      roomOutputs.push(output);
      outputs.set(roomId, roomOutputs);

      io.to(roomId).emit('execution_result', output);
    } catch (err) {
      socket.emit('execution_error', {
        error: 'Failed to execute code',
        details: err.message
      });
    }
  });

  socket.on('leave_room', ({ roomId, userId }) => {
    const room = rooms.get(roomId);
    if (room) {
      room.users = room.users.filter(user => user.id !== userId);
      room.cursors.delete(userId);
      io.to(roomId).emit('user_left', {
        room: {
          ...room,
          id: roomId,
          cursors: Array.from(room.cursors.entries())
        },
        userId
      });
    }
    socket.leave(roomId);
  });

  socket.on('chat_message', ({ roomId, message }) => {
    const room = rooms.get(roomId);
    if (room) {
      room.history.push(message);
      io.to(roomId).emit('chat_message', { roomId, message });
    }
  });

  socket.on('error', (error) => {
    console.error('Socket error:', error);
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    rooms.forEach((room, roomId) => {
      const user = room.users.find(u => u.socketId === socket.id);
      if (user) {
        room.users = room.users.filter(u => u.socketId !== socket.id);
        room.cursors.delete(user.id);
        io.to(roomId).emit('user_left', {
          room: {
            ...room,
            id: roomId,
            cursors: Array.from(room.cursors.entries())
          },
          userId: user.id
        });
      }
    });
  });
});

// Start server with error handling
const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});

// Handle server errors
httpServer.on('error', (error) => {
  console.error('Server error:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});