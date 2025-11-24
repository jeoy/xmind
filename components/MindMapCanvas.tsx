import React, { useMemo, useRef, useState, useEffect } from 'react';
import * as d3 from 'd3-hierarchy';
import { MindMapData, TreeLayoutNode, ViewportState } from '../types';
import { Plus, Minus, Move, Loader2, Sparkles, Trash2, ChevronRight, ChevronDown, GitCommitVertical } from 'lucide-react';
import { generateIdeas } from '../services/geminiService';

interface MindMapCanvasProps {
  data: MindMapData[];
  onDataChange: (newData: MindMapData[]) => void;
}

const MindMapCanvas: React.FC<MindMapCanvasProps> = ({ data, onDataChange }) => {
  const [viewport, setViewport] = useState<ViewportState>({ x: window.innerWidth / 2, y: window.innerHeight / 2, scale: 1 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Dragging State
  const [dragMode, setDragMode] = useState<'NONE' | 'PAN' | 'NODE'>('NONE');
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [nodeOffsets, setNodeOffsets] = useState<Record<string, {x: number, y: number}>>({});
  
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // --- Keyboard Shortcuts ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editingId) return; // Disable shortcuts while editing text

      if (e.key === 'Tab' && selectedId) {
        e.preventDefault();
        addChildNode(selectedId);
      } else if (e.key === 'Enter' && selectedId) {
        e.preventDefault();
        addSiblingNode(selectedId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        deleteNode(selectedId);
      } else if (e.key === 'Escape') {
        setSelectedId(null);
        setEditingId(null);
      } else if (e.key === ' ' && selectedId && e.ctrlKey) {
        e.preventDefault();
        handleAIGenerate(selectedId);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedId, editingId, data]);

  // --- Tree Layout Calculation ---
  const { nodes, links } = useMemo(() => {
    let allNodes: TreeLayoutNode[] = [];
    let allLinks: { source: TreeLayoutNode; target: TreeLayoutNode }[] = [];
    const computedOffsets = new Map<string, {x: number, y: number}>();

    data.forEach((rootData) => {
        // Create hierarchy
        const root = d3.hierarchy<MindMapData>(rootData);

        // Handle Collapse/Expand
        root.each((node) => {
            if (node.data.isExpanded === false && node.children) {
                // @ts-ignore - D3 type workaround
                node.children = null; 
            }
        });
        
        // Configure tree layout: horizontal
        // nodeSize: [height, width] because we swap x/y later
        const treeLayout = d3.tree<MindMapData>().nodeSize([60, 240]); 
        treeLayout(root);

        const nodesList = root.descendants() as unknown as TreeLayoutNode[];
        const linksList = root.links() as unknown as { source: TreeLayoutNode; target: TreeLayoutNode }[];

        // Base Position for this Root (from data)
        const rootBaseX = rootData.x || 0;
        const rootBaseY = rootData.y || 0;

        nodesList.forEach(node => {
            // Calculate Recursive Offsets
            const parentTotal = (node.parent && computedOffsets.get(node.parent.data.id)) || { x: 0, y: 0 };
            const localOffset = nodeOffsets[node.data.id] || { x: 0, y: 0 };
            
            const totalOffset = { 
                x: parentTotal.x + localOffset.x,
                y: parentTotal.y + localOffset.y 
            };
            computedOffsets.set(node.data.id, totalOffset);

            // Apply positions
            // In D3 tree output: node.x is "vertical" (along height), node.y is "horizontal" (along depth/width)
            // We want to render: CanvasX = horizontal, CanvasY = vertical
            // So we map: CanvasX = D3.y, CanvasY = D3.x
            
            // 1. D3 Layout + Root Base Position
            const d3X = node.y; // Horizontal (distance from root)
            const d3Y = node.x; // Vertical (tree spread)

            // 2. Add Base Coordinates of the Root (only affects X for root-relative, but we want absolute)
            // We treat rootData.x as global Canvas X, rootData.y as global Canvas Y.
            // D3 centers the root at (0,0) locally.
            
            let finalX = d3X + rootBaseX;
            let finalY = d3Y + rootBaseY;

            // 3. Add Drag Offsets
            // localOffset.x is horizontal drag, localOffset.y is vertical drag
            // totalOffset accumulates these down the tree
            finalX += totalOffset.x;
            finalY += totalOffset.y;

            // Store back in node
            node.y = finalX; // Used as left
            node.x = finalY; // Used as top
        });

        allNodes = [...allNodes, ...nodesList];
        allLinks = [...allLinks, ...linksList];
    });

    return {
      nodes: allNodes,
      links: allLinks,
    };
  }, [data, nodeOffsets]);

  // --- CRUD Operations ---
  
  // Helper to find a node across all trees
  const findNodeInTree = (node: MindMapData, id: string): MindMapData | null => {
    if (node.id === id) return node;
    if (node.children) {
        for (const child of node.children) {
            const found = findNodeInTree(child, id);
            if (found) return found;
        }
    }
    return null;
  };

  const findNode = (id: string): MindMapData | null => {
    for (const root of data) {
        const found = findNodeInTree(root, id);
        if (found) return found;
    }
    return null;
  };

  const findParentInTree = (node: MindMapData, id: string): MindMapData | null => {
    if (node.children) {
        for (const child of node.children) {
            if (child.id === id) return node;
            const found = findParentInTree(child, id);
            if (found) return found;
        }
    }
    return null;
  };

  const findParent = (id: string): { parent: MindMapData | null, rootIndex: number } => {
    for (let i = 0; i < data.length; i++) {
        if (data[i].id === id) return { parent: null, rootIndex: i }; // It is a root
        const parent = findParentInTree(data[i], id);
        if (parent) return { parent, rootIndex: i };
    }
    return { parent: null, rootIndex: -1 };
  };

  const toggleCollapse = (id: string) => {
    const newData = JSON.parse(JSON.stringify(data));
    // Find node in newData
    for (const root of newData) {
        const node = findNodeInTree(root, id);
        if (node) {
            node.isExpanded = node.isExpanded === undefined ? false : !node.isExpanded;
            break;
        }
    }
    onDataChange(newData);
  };

  const addChildNode = (parentId: string) => {
    const newData = JSON.parse(JSON.stringify(data));
    let parentFound = false;
    for (const root of newData) {
        const parent = findNodeInTree(root, parentId);
        if (parent) {
            const newId = `node-${Date.now()}`;
            parent.children = parent.children || [];
            parent.children.push({ id: newId, text: 'New Idea', children: [], isExpanded: true });
            parent.isExpanded = true; 
            parentFound = true;
            setTimeout(() => {
                setSelectedId(newId);
                setEditingId(newId);
            }, 50);
            break;
        }
    }
    if (parentFound) onDataChange(newData);
  };

  const addSiblingNode = (currentId: string) => {
    const newData = JSON.parse(JSON.stringify(data));
    const { parent, rootIndex } = findParent(currentId);

    if (parent) {
      // It's a normal child node
      // Find the parent in the new data structure (redundant search but safe)
      // Optimization: we can just traverse newData based on ID if we assume structure match
      // For simplicity, let's re-search
      for (const root of newData) {
          const newParent = findNodeInTree(root, parent.id);
          if (newParent) {
             const newId = `node-${Date.now()}`;
             newParent.children.push({ id: newId, text: 'New Topic', children: [], isExpanded: true });
             onDataChange(newData);
             setTimeout(() => {
                setSelectedId(newId);
                setEditingId(newId);
             }, 50);
             return;
          }
      }
    } else if (rootIndex !== -1) {
        // It is a root node. "Sibling" of a root is another root.
        const newId = `root-${Date.now()}`;
        // Position it slightly offset from current root
        const currentRoot = newData[rootIndex];
        const newRoot = {
            id: newId,
            text: 'New Central Topic',
            children: [],
            isExpanded: true,
            x: (currentRoot.x || 0) + 300,
            y: (currentRoot.y || 0)
        };
        newData.splice(rootIndex + 1, 0, newRoot);
        onDataChange(newData);
        setTimeout(() => {
            setSelectedId(newId);
            setEditingId(newId);
        }, 50);
    }
  };

  const deleteNode = (id: string) => {
    const newData = JSON.parse(JSON.stringify(data)) as MindMapData[];
    
    // Check if it's a root
    const rootIndex = newData.findIndex(r => r.id === id);
    if (rootIndex !== -1) {
        if (newData.length > 1) {
            newData.splice(rootIndex, 1);
            onDataChange(newData);
            setSelectedId(null);
        }
        return;
    }

    // Check children
    let parentFound: MindMapData | null = null;
    for (const root of newData) {
        parentFound = findParentInTree(root, id);
        if (parentFound) break;
    }

    if (parentFound) {
      parentFound.children = parentFound.children.filter((c: MindMapData) => c.id !== id);
      onDataChange(newData);
      setSelectedId(parentFound.id);
    }
  };

  const updateNodeText = (id: string, newText: string) => {
    const newData = JSON.parse(JSON.stringify(data));
    for (const root of newData) {
        const node = findNodeInTree(root, id);
        if (node) {
            node.text = newText;
            onDataChange(newData);
            break;
        }
    }
  };

  const handleAIGenerate = async (id: string) => {
    if (isGenerating) return;
    const node = findNode(id);
    if (!node) return;

    setIsGenerating(true);
    try {
      const suggestions = await generateIdeas(node.text);
      
      const newData = JSON.parse(JSON.stringify(data));
      let targetNode: MindMapData | null = null;
      for (const root of newData) {
          targetNode = findNodeInTree(root, id);
          if (targetNode) break;
      }
      
      if (targetNode) {
        suggestions.forEach((text, index) => {
            targetNode!.children.push({
                id: `ai-${Date.now()}-${index}`,
                text: text,
                children: [],
                isExpanded: true
            });
        });
        targetNode.isExpanded = true;
        onDataChange(newData);
      }
    } catch (e) {
      alert("Failed to generate ideas. Please check API Key.");
    } finally {
      setIsGenerating(false);
    }
  };

  // --- Canvas Interaction ---
  const handleMouseDown = (e: React.MouseEvent) => {
    if (editingId) return;
    if (e.target === containerRef.current || (e.target as HTMLElement).tagName === 'SVG') {
        setDragMode('PAN');
        setDragStart({ x: e.clientX, y: e.clientY });
        setSelectedId(null);
        setEditingId(null);
    }
  };

  const handleNodeMouseDown = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (editingId === id) return;

    setDragMode('NODE');
    setDraggedNodeId(id);
    setDragStart({ x: e.clientX, y: e.clientY });
    setSelectedId(id);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (dragMode === 'NONE') return;

    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    setDragStart({ x: e.clientX, y: e.clientY });

    if (dragMode === 'PAN') {
      setViewport(prev => ({
        ...viewport,
        x: prev.x + dx,
        y: prev.y + dy,
      }));
    } else if (dragMode === 'NODE' && draggedNodeId) {
        const scale = viewport.scale;
        const deltaX = dx / scale;
        const deltaY = dy / scale;

        setNodeOffsets(prev => {
            const current = prev[draggedNodeId] || { x: 0, y: 0 };
            return {
                ...prev,
                [draggedNodeId]: {
                    x: current.x + deltaX,
                    y: current.y + deltaY
                }
            };
        });
    }
  };

  const handleMouseUp = () => {
    setDragMode('NONE');
    setDraggedNodeId(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const s = e.deltaY > 0 ? 0.9 : 1.1;
        setViewport(prev => ({ ...prev, scale: Math.min(Math.max(0.1, prev.scale * s), 4) }));
    } else {
        setViewport(prev => ({ ...prev, x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
    }
  };

  // --- Rendering ---
  
  const generatePath = (source: {x: number, y: number}, target: {x: number, y: number}) => {
    // source.x is top, source.y is left
    const s = { x: source.y, y: source.x };
    const t = { x: target.y, y: target.x };
    
    return `M${s.x},${s.y} 
            C${(s.x + t.x) / 2},${s.y} 
             ${(s.x + t.x) / 2},${t.y} 
             ${t.x},${t.y}`;
  };

  useEffect(() => {
      if (editingId && inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
      }
  }, [editingId]);

  return (
    <div 
        className={`w-full h-full relative overflow-hidden bg-slate-50 select-none
            ${dragMode === 'PAN' ? 'cursor-grabbing' : 'cursor-grab'}
        `}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        ref={containerRef}
    >
        {/* Toolbar Overlay */}
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 flex gap-2 bg-white/90 backdrop-blur shadow-lg rounded-xl p-2 border border-slate-200">
             <button 
                onClick={() => selectedId && addChildNode(selectedId)}
                disabled={!selectedId}
                className="p-2 hover:bg-slate-100 rounded-lg text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title="Add Child (Tab)"
             >
                 <ChevronRight size={20} />
             </button>
             <button 
                onClick={() => selectedId && addSiblingNode(selectedId)}
                disabled={!selectedId}
                className="p-2 hover:bg-slate-100 rounded-lg text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title="Add Sibling (Enter)"
             >
                 <ChevronDown size={20} />
             </button>
             <div className="w-px bg-slate-200 my-1"></div>
             <button 
                onClick={() => selectedId && handleAIGenerate(selectedId)}
                disabled={!selectedId || isGenerating}
                className={`p-2 rounded-lg text-indigo-600 font-medium flex items-center gap-2 hover:bg-indigo-50 disabled:opacity-50 transition-all ${isGenerating ? 'animate-pulse' : ''}`}
                title="AI Expand (Ctrl + Space)"
             >
                 {isGenerating ? <Loader2 className="animate-spin" size={18}/> : <Sparkles size={18} />}
                 <span className="text-sm">AI Expand</span>
             </button>
             <div className="w-px bg-slate-200 my-1"></div>
             <button 
                onClick={() => selectedId && deleteNode(selectedId)}
                disabled={!selectedId}
                className="p-2 hover:bg-red-50 text-red-500 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title="Delete (Del)"
             >
                 <Trash2 size={18} />
             </button>
        </div>

        {/* Zoom Controls */}
        <div className="absolute bottom-6 right-6 flex flex-col gap-2 bg-white shadow-md rounded-lg p-1 border border-slate-200 z-50">
             <button onClick={() => setViewport(v => ({...v, scale: v.scale + 0.1}))} className="p-2 hover:bg-slate-100 rounded"><Plus size={16}/></button>
             <button onClick={() => setViewport(v => ({...v, scale: Math.max(0.1, v.scale - 0.1)}))} className="p-2 hover:bg-slate-100 rounded"><Minus size={16}/></button>
             <button onClick={() => setViewport({x: window.innerWidth/2, y: window.innerHeight/2, scale: 1})} className="p-2 hover:bg-slate-100 rounded text-slate-500"><Move size={16}/></button>
        </div>

        <div 
            className="absolute origin-top-left transition-transform duration-75 ease-out"
            style={{ 
                transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})` 
            }}
        >
            <svg className="overflow-visible pointer-events-none absolute top-0 left-0" style={{ width: 1, height: 1 }}>
                {links.map((link, i) => (
                    <path
                        key={`${link.source.data.id}-${link.target.data.id}`}
                        d={generatePath(link.source, link.target)}
                        fill="none"
                        stroke="#cbd5e1"
                        strokeWidth="2"
                    />
                ))}
            </svg>

            {nodes.map((node) => {
                const isSelected = selectedId === node.data.id;
                const isRoot = node.depth === 0;
                
                // Note: we already swapped x and y in useMemo
                const top = node.x; 
                const left = node.y;

                const hasChildren = node.data.children && node.data.children.length > 0;

                return (
                    <div
                        key={node.data.id}
                        onMouseDown={(e) => handleNodeMouseDown(e, node.data.id)}
                        className={`absolute flex items-center justify-center p-3 rounded-xl shadow-sm border-2 transition-colors duration-200
                            ${isSelected 
                                ? 'border-indigo-500 ring-4 ring-indigo-100 bg-white z-10' 
                                : 'border-slate-200 bg-white hover:border-indigo-300'
                            }
                            ${isRoot ? 'bg-slate-900 text-white border-slate-800' : ''}
                            ${draggedNodeId === node.data.id ? 'cursor-grabbing shadow-lg scale-105' : 'cursor-pointer'}
                        `}
                        style={{
                            transform: `translate(${left}px, ${top}px) translate(-50%, -50%)`,
                            minWidth: isRoot ? '160px' : '120px',
                            maxWidth: '300px',
                        }}
                        onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(node.data.id);
                        }}
                        onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingId(node.data.id);
                        }}
                    >
                        {editingId === node.data.id ? (
                            <input
                                ref={inputRef}
                                className={`bg-transparent outline-none text-center w-full min-w-[100px] ${isRoot ? 'text-white' : 'text-slate-800'}`}
                                value={node.data.text}
                                onChange={(e) => updateNodeText(node.data.id, e.target.value)}
                                onBlur={() => setEditingId(null)}
                                onKeyDown={(e) => {
                                    if(e.key === 'Enter') setEditingId(null);
                                    e.stopPropagation(); 
                                }}
                            />
                        ) : (
                            <span className={`font-medium text-center pointer-events-none truncate ${isRoot ? 'text-white' : 'text-slate-800'}`}>
                                {node.data.text}
                            </span>
                        )}
                        
                        {/* Expand/Collapse Toggle */}
                        {hasChildren && (
                            <div 
                                onClick={(e) => {
                                    e.stopPropagation();
                                    toggleCollapse(node.data.id);
                                }}
                                className="absolute -right-3 top-1/2 -translate-y-1/2 w-5 h-5 bg-white border border-slate-300 rounded-full flex items-center justify-center cursor-pointer hover:bg-slate-50 hover:border-indigo-400 z-20 shadow-sm transition-colors"
                            >
                                <div className={`w-1.5 h-1.5 bg-slate-500 rounded-full transition-all ${node.data.isExpanded === false ? 'w-2 h-2 bg-indigo-500' : ''}`} />
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    </div>
  );
};

export default MindMapCanvas;