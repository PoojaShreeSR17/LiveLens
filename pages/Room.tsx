import React, { useEffect, useState } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { nanoid } from 'nanoid';
import CodeEditor from '../components/Editor/CodeEditor';
import OutputPanel from '../components/Output/OutputPanel';
import LanguageSelector from '../components/Editor/LanguageSelector';
import { Room as RoomType, User, Message, Language } from '../types';
import { DEFAULT_LANGUAGE } from '../utils/languageOptions';
import { useSocket } from '../context/SocketContext';
import { useUser } from '../context/UserContext';
import RoomInfo from '../components/Room/RoomInfo';
import UserList from '../components/Room/UserList';
import ChatPanel from '../components/Room/ChatPanel';
import Header from '../components/common/Header';
import { MessageSquare, X, Play, Sun, Moon } from 'lucide-react';

interface LocationState {
  isNewRoom?: boolean;
  roomName?: string;
  language?: Language;
}

interface Output {
  id: number;
  timestamp: string;
  code: string;
  language: string;
  result: string;
  error: string | null;
}

const Room: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as LocationState;
  const { connectSocket, joinRoom, leaveRoom, socket, isConnected } = useSocket();
  const { currentUser } = useUser();

  const [room, setRoom] = useState<RoomType | null>(null);
  const [code, setCode] = useState<string>('// Start coding here...');
  const [language, setLanguage] = useState<Language>(state?.language || DEFAULT_LANGUAGE);
  const [messages, setMessages] = useState<Message[]>([]);
  const [outputs, setOutputs] = useState<Output[]>([]);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [theme, setTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [lastCodeUpdate, setLastCodeUpdate] = useState<Date | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const roomLink = `${window.location.origin}/room/${roomId}`;

  useEffect(() => {
    if (!currentUser) {
      navigate('/', { replace: true });
      return;
    }

    const connectAndJoin = async () => {
      if (!isConnected) {
        await connectSocket();
      }

      if (roomId && currentUser) {
        if (state?.isNewRoom) {
          const newRoom: RoomType = {
            id: roomId,
            name: state.roomName || 'Untitled Room',
            language: language.id,
            users: [currentUser],
          };
          setRoom(newRoom);
        }

        joinRoom(roomId, currentUser);
      }
    };

    connectAndJoin();

    return () => {
      if (roomId && currentUser) {
        leaveRoom(roomId, currentUser.id);
      }
    };
  }, [roomId, currentUser, isConnected]);

  useEffect(() => {
    if (!socket) return;

    socket.on('execution_result', (output: Output) => {
      setOutputs(prev => [...prev, output]);
    });

    socket.on('output_state', ({ outputs: roomOutputs }) => {
      setOutputs(roomOutputs);
    });

    return () => {
      socket.off('execution_result');
      socket.off('output_state');
    };
  }, [socket]);

  const handleCodeChange = (newCode: string) => {
    setCode(newCode);
    setLastCodeUpdate(new Date());
  };

  const handleLanguageChange = (newLanguage: Language) => {
    setLanguage(newLanguage);
    setRoom((prev) => (prev ? { ...prev, language: newLanguage.id } : null));
  };

  const handleCursorChange = (position: { line: number; column: number }) => {
    if (socket && currentUser) {
      socket.emit('cursor_update', {
        roomId,
        userId: currentUser.id,
        position,
      });
    }
  };

  const handleRunCode = () => {
    if (socket && roomId) {
      socket.emit('execute_code', {
        roomId,
        code,
        language: language.id,
      });
    }
  };

  const handleSendMessage = (text: string) => {
    if (!currentUser || !roomId) return;
    
    const newMessage: Message = {
      id: nanoid(),
      userId: currentUser.id,
      userName: currentUser.name,
      userColor: currentUser.color,
      text,
      timestamp: Date.now(),
    };
    
    setMessages((prev) => [...prev, newMessage]);
    
    if (socket) {
      socket.emit('chat_message', { roomId, message: newMessage });
    }
  };

  const toggleTheme = () => {
    setTheme(prev => prev === 'vs-dark' ? 'light' : 'vs-dark');
  };

  if (!currentUser) {
    return null;
  }

  return (
    <div className={`min-h-screen flex flex-col ${theme === 'vs-dark' ? 'theme-dark' : 'theme-light'}`}>
      <Header />
      
      <main className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <div className={`sidebar bg-gray-900 border-r border-gray-800 p-4 flex flex-col ${isSidebarOpen ? 'open' : ''}`}>
          {room && <RoomInfo room={room} roomLink={roomLink} />}
          {room && <UserList users={room.users} currentUserId={currentUser?.id} />}
          <div className="flex-1 mt-4">
            <ChatPanel
              messages={messages}
              currentUser={currentUser}
              onSendMessage={handleSendMessage}
            />
          </div>
        </div>
        
        {/* Editor Area */}
        <div className="editor-wrapper">
          <div className="bg-gray-800 border-b border-gray-700 p-4 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                className="md:hidden p-2 hover:bg-gray-700 rounded-md"
              >
                <MessageSquare size={20} />
              </button>
              <LanguageSelector
                selectedLanguage={language}
                onChange={handleLanguageChange}
              />
              <button
                onClick={handleRunCode}
                className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-md transition-colors"
              >
                <Play size={16} />
                <span>Run</span>
              </button>
            </div>
            <div className="flex items-center gap-4">
              <button
                onClick={toggleTheme}
                className="p-2 hover:bg-gray-700 rounded-md"
              >
                {theme === 'vs-dark' ? <Sun size={20} /> : <Moon size={20} />}
              </button>
              {lastCodeUpdate && (
                <span className="text-xs text-gray-400">
                  Last update: {lastCodeUpdate.toLocaleTimeString()}
                </span>
              )}
            </div>
          </div>
          
          <div className="editor-content p-4">
            <div className="split-pane split-pane-horizontal h-full">
              <div className="split-pane-content">
                <CodeEditor
                  code={code}
                  language={language}
                  roomId={roomId || ''}
                  onChange={handleCodeChange}
                  onCursorChange={handleCursorChange}
                  theme={theme}
                />
              </div>
              <div className="split-pane-content">
                <OutputPanel outputs={outputs} />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Room;