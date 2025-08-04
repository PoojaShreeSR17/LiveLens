import React, { useEffect, useRef, useState } from 'react';
import Editor, { Monaco } from '@monaco-editor/react';
import { editor } from 'monaco-editor';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';
import { Language } from '../../types';
import { DEFAULT_LANGUAGE } from '../../utils/languageOptions';
import EditorSkeleton from './EditorSkeleton';

interface CodeEditorProps {
  code: string;
  language: Language;
  roomId: string;
  onChange: (value: string) => void;
  onCursorChange?: (position: { line: number; column: number }) => void;
  readOnly?: boolean;
  theme?: 'vs-dark' | 'light';
}

const CodeEditor: React.FC<CodeEditorProps> = ({
  code,
  language,
  roomId,
  onChange,
  onCursorChange,
  readOnly = false,
  theme = 'vs-dark'
}) => {
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const [isEditorReady, setIsEditorReady] = useState(false);

  useEffect(() => {
    const setupYjs = async () => {
      if (!editorRef.current || !monacoRef.current) return;

      const doc = new Y.Doc();
      
      // Get the WebContainer hostname from the current URL
      const hostname = window.location.hostname;
      const isWebContainer = hostname.includes('webcontainer-api.io');
      
      // Determine the WebSocket URL based on the environment
      const wsUrl = isWebContainer
        ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${hostname}/collaboration`
        : 'ws://localhost:3001/collaboration';

      const provider = new WebsocketProvider(
        wsUrl,
        roomId,
        doc,
        { connect: true }
      );

      const type = doc.getText('monaco');
      const model = editorRef.current.getModel();
      
      if (model) {
        const binding = new MonacoBinding(
          type,
          model,
          new Set([editorRef.current]),
          provider.awareness
        );

        provider.awareness.setLocalStateField('user', {
          name: 'User',
          color: '#' + Math.floor(Math.random()*16777215).toString(16)
        });

        return () => {
          binding.destroy();
          doc.destroy();
          provider.destroy();
        };
      }
    };

    if (isEditorReady) {
      setupYjs();
    }
  }, [isEditorReady, roomId]);

  useEffect(() => {
    if (editorRef.current) {
      const disposable = editorRef.current.onDidChangeCursorPosition((e) => {
        if (onCursorChange) {
          onCursorChange({
            line: e.position.lineNumber,
            column: e.position.column,
          });
        }
      });

      return () => disposable.dispose();
    }
  }, [onCursorChange]);

  const handleEditorDidMount = (editor: editor.IStandaloneCodeEditor, monaco: Monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    setIsEditorReady(true);
    
    editor.focus();

    // Set up cursor decorations
    const decorations = new Map();
    
    window.addEventListener('message', (event) => {
      if (event.data.type === 'cursor-update') {
        const { userId, position, color } = event.data;
        
        // Remove old decoration
        const oldDecoration = decorations.get(userId);
        if (oldDecoration) {
          editor.deltaDecorations([oldDecoration], []);
        }
        
        // Add new decoration
        const newDecorations = editor.deltaDecorations([], [{
          range: new monaco.Range(
            position.line,
            position.column,
            position.line,
            position.column + 1
          ),
          options: {
            className: `cursor-${userId}`,
            hoverMessage: { value: `Cursor: ${userId}` },
            beforeContentClassName: `cursor-${userId}-before`,
          }
        }]);
        
        decorations.set(userId, newDecorations[0]);
      }
    });
  };

  const handleEditorChange = (value: string | undefined) => {
    if (value !== undefined) {
      onChange(value);
    }
  };

  return (
    <div className="h-full w-full relative rounded-md overflow-hidden border border-gray-700">
      {!isEditorReady && <EditorSkeleton />}
      <Editor
        height="100%"
        defaultLanguage={DEFAULT_LANGUAGE.id}
        language={language.id}
        value={code}
        onChange={handleEditorChange}
        theme={theme}
        options={{
          fontSize: 14,
          minimap: { enabled: true },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          wordWrap: 'on',
          readOnly,
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
          renderWhitespace: 'selection',
          lineNumbers: 'on',
          folding: true,
          foldingStrategy: 'indentation',
          bracketPairColorization: { enabled: true },
          formatOnPaste: true,
          formatOnType: true,
          suggest: {
            showWords: true,
            showSnippets: true,
            showUsers: true,
          },
          parameterHints: { enabled: true },
          quickSuggestions: true,
          snippetSuggestions: 'top',
        }}
        onMount={handleEditorDidMount}
        loading={<EditorSkeleton />}
      />
    </div>
  );
};

export default CodeEditor;