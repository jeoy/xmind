import React, { useState } from 'react';
import MindMapCanvas from './components/MindMapCanvas';
import { INITIAL_DATA } from './constants';
import { MindMapData } from './types';
import { BrainCircuit, GitCommitVertical } from 'lucide-react';

const App: React.FC = () => {
  const [data, setData] = useState<MindMapData[]>(INITIAL_DATA);
  const [showWelcome, setShowWelcome] = useState(true);

  const addNewRoot = () => {
    const newRoot: MindMapData = {
        id: `root-${Date.now()}`,
        text: 'New Topic',
        children: [],
        isExpanded: true,
        x: 0, // Will be offset by viewport in visual mind, but for data 0 is fine, user will drag it.
        y: 0 
    };
    // Optimization: Add near other roots or center?
    // Let's just add it. The user can drag it.
    // Better UX: Offset it slightly if there are others.
    const lastRoot = data[data.length - 1];
    if (lastRoot) {
        newRoot.x = (lastRoot.x || 0) + 50;
        newRoot.y = (lastRoot.y || 0) + 150;
    }

    setData([...data, newRoot]);
  };

  return (
    <div className="w-screen h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="h-14 border-b border-slate-200 bg-white flex items-center justify-between px-6 z-10 shadow-sm flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="bg-indigo-600 p-1.5 rounded-lg">
            <BrainCircuit className="text-white w-5 h-5" />
          </div>
          <h1 className="font-bold text-lg tracking-tight text-slate-800">AI MindMap Pro</h1>
        </div>
        
        <div className="flex items-center gap-2">
            <button 
                onClick={addNewRoot}
                className="flex items-center gap-2 px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-sm font-medium transition-colors border border-indigo-200"
            >
                <GitCommitVertical size={16} />
                New Root Node
            </button>
        </div>

        <div className="flex items-center gap-4 text-sm text-slate-500">
            <span className="hidden md:inline">Press <strong>Tab</strong> to insert child, <strong>Enter</strong> for sibling</span>
            <div className="h-4 w-px bg-slate-200"></div>
            <a href="#" className="hover:text-indigo-600 transition-colors">Docs</a>
            <a href="#" className="hover:text-indigo-600 transition-colors">Export</a>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 relative overflow-hidden">
        <MindMapCanvas data={data} onDataChange={setData} />
        
        {/* Welcome Toast */}
        {showWelcome && (
            <div className="absolute bottom-6 left-6 max-w-sm bg-indigo-900 text-white p-4 rounded-xl shadow-xl flex items-start gap-3 z-50 animate-in slide-in-from-bottom-5 fade-in duration-500">
                <BrainCircuit className="w-6 h-6 mt-1 flex-shrink-0 text-indigo-300" />
                <div>
                    <h3 className="font-semibold mb-1">Welcome to MindMap Pro!</h3>
                    <p className="text-sm text-indigo-100 leading-relaxed mb-3">
                        Double-click any node to edit. Use <span className="font-mono bg-indigo-800 px-1 rounded">Ctrl+Space</span> to let AI generate ideas for you.
                        You can now create multiple root nodes!
                    </p>
                    <button 
                        onClick={() => setShowWelcome(false)}
                        className="text-xs font-semibold bg-white text-indigo-900 px-3 py-1.5 rounded hover:bg-indigo-50 transition-colors"
                    >
                        Got it
                    </button>
                </div>
            </div>
        )}
      </main>
    </div>
  );
};

export default App;