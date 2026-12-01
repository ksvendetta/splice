import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Cable, Circuit, InsertCable, parseCircuitIdParts } from "@shared/schema";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CableCard } from "@/components/CableCard";
import { CableForm, type CableFormSubmit } from "@/components/CableForm";
import { spliceNewCableCircuits } from "@/lib/spliceCircuit";
import { CableVisualization } from "@/components/CableVisualization";
import { CircuitManagement } from "@/components/CircuitManagement";
import { SpliceTree } from "@/components/SpliceTree";
import { CropDialog } from "@/components/CameraCaptureDialog";
import { UndoButton } from "@/components/UndoButton";
import { HistoryButton } from "@/components/HistoryButton";
import { QrShareButton } from "@/components/QrShareButton";
import { SpliceSortHeader, type SpliceSortMode } from "@/components/SpliceSortHeader";
import { RingMarks } from "@/components/MicroFiberBadge";
import { MICRO_TUBE_SIZE, getMicroRingCount, getMicroStrandColor, getMicroTubeColor, getMicroTubeNumber } from "@/lib/microFiber";
import { Plus, Cable as CableIcon, Workflow, Save, Download, FolderOpen, RotateCcw, Edit2, Check, X, Trash2, Layers, Home as HomeIcon, Phone, Sparkles, HelpCircle, Play } from "lucide-react";
import { HelpTip } from "@/components/HelpTip";
import { TutorialCursor } from "@/components/TutorialCursor";
import { runTutorial, type CursorPos } from "@/lib/tutorialRunner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Switch as ToggleSwitch } from "@/components/ui/switch";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { sourceCableName, isSubSpliceSource } from "@/lib/cableNaming";
import { newProjectName, readProjectName, writeProjectName, projectNameFromFile } from "@/lib/saveNaming";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ChevronLeft, ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function Home({ mode, setMode }: { mode: "fiber" | "copper"; setMode: (mode: "fiber" | "copper") => void }) {
  const { toast } = useToast();
  const [helpMode, setHelpMode] = useState(false);
  const [tutorialRunning, setTutorialRunning] = useState(false);
  const [tutorialDialogOpen, setTutorialDialogOpen] = useState(false);
  const tutorialAbortRef = useRef<AbortController | null>(null);
  const [cursorPos, setCursorPos] = useState<CursorPos>({ x: 0, y: 0, visible: false, clicking: false });
  const [selectedCableId, setSelectedCableId] = useState<string | null>(null);
  const cableDetailsRef = useRef<HTMLDivElement>(null);
  const scrollDetailsIntoView = useRef(false);
  const [activeTab, setActiveTab] = useState("input");
  // Splice tables open as fullscreen dialogs, launched from the chips below the
  // cable list - same interaction model as the Android build.
  const [spliceMappingCableId, setSpliceMappingCableId] = useState<string | null>(null);
  const [spliceMappingType, setSpliceMappingType] = useState<"dist" | "feed" | "prefix">("dist");
  const [contextCableId, setContextCableId] = useState<string | null>(null);
  const [cableDialogOpen, setCableDialogOpen] = useState(false);
  const [editingCable, setEditingCable] = useState<Cable | null>(null);
  const [editingType, setEditingType] = useState(false);
  const [editingSize, setEditingSize] = useState(false);
  const [tempType, setTempType] = useState<"Feed" | "Distribution">("Feed");
  const [tempSize, setTempSize] = useState<number>(144);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveFileName, setSaveFileName] = useState("");
  // The project that is currently open. Every change auto-saves over the
  // stored project of this name; a new project gets a date/time stamp until
  // the user renames it.
  const [projectName, setProjectName] = useState<string>(() => readProjectName(mode));
  const [editingProjectName, setEditingProjectName] = useState(false);
  const [tempProjectName, setTempProjectName] = useState("");
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [useRibbonView, setUseRibbonView] = useState(true);
  // Which column each splice table is ordered by, keyed by table
  const [spliceSortModes, setSpliceSortModes] = useState<Record<string, SpliceSortMode>>({});
  const getSpliceSort = (key: string, fallback: SpliceSortMode) => spliceSortModes[key] ?? fallback;
  const setSpliceSort = (key: string, mode: SpliceSortMode) =>
    setSpliceSortModes((prev) => ({ ...prev, [key]: mode }));
  const [spliceTreeOpen, setSpliceTreeOpen] = useState(() => {
    const stored = localStorage.getItem(`spliceTreeOpen-${mode}`);
    return stored === null ? true : stored === "true";
  });

  // Splice naming state
  const [mainSpliceName, setMainSpliceName] = useState<string>(() => {
    return localStorage.getItem(`spliceName-${mode}`) ?? "Main";
  });
  const [spliceNamingDialogOpen, setSpliceNamingDialogOpen] = useState(false);
  const [spliceNamingInput, setSpliceNamingInput] = useState("");
  const [spliceNamingContext, setSpliceNamingContext] = useState<"main" | "sub">("main");
  const [pendingSpliceContextCable, setPendingSpliceContextCable] = useState<Cable | null>(null);
  const [editingMainSpliceName, setEditingMainSpliceName] = useState(false);
  const [tempMainSpliceName, setTempMainSpliceName] = useState("");

  // Camera capture state — lives at page level so it survives dialog close/reopen
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const cameraActiveRef = useRef(false);
  const [cameraRawImage, setCameraRawImage] = useState<string>("");
  const [cropDialogOpen, setCropDialogOpen] = useState(false);
  const [cameraOcrImage, setCameraOcrImage] = useState<string>("");

  const handleCameraFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      // User cancelled camera — allow dialog to close normally again
      cameraActiveRef.current = false;
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      // Use setTimeout to let the browser fully settle after returning from camera
      setTimeout(() => {
        setCameraRawImage(reader.result as string);
        setCropDialogOpen(true);
        setCableDialogOpen(true);
        cameraActiveRef.current = false;
      }, 200);
    };
    reader.onerror = () => {
      cameraActiveRef.current = false;
    };
    reader.readAsDataURL(file);
    // Reset after reading completes, not immediately
    setTimeout(() => { if (e.target) e.target.value = ""; }, 500);
  };

  const handleTakePicture = () => {
    cameraActiveRef.current = true;
    cameraInputRef.current?.click();
  };

  // Use mode-specific API endpoints to keep fiber and copper data separate
  const apiMode = mode === "fiber" ? "fiber" : "copper";
  const cablesEndpoint = `/api/${apiMode}/cables`;
  const circuitsEndpoint = `/api/${apiMode}/circuits`;

  const { data: cables = [], isLoading: cablesLoading } = useQuery<Cable[]>({
    queryKey: [cablesEndpoint],
  });

  const { data: allCircuits = [], isLoading: circuitsLoading } = useQuery<Circuit[]>({
    queryKey: [circuitsEndpoint],
  });

  // Follow the mode switch: each mode remembers its own open project.
  useEffect(() => {
    setProjectName(readProjectName(mode));
  }, [mode]);

  const openProject = (name: string) => {
    writeProjectName(mode, name);
    setProjectName(name);
  };

  const cancelPendingAutoSave = () => {
    if (autoSaveTimer.current) {
      clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = null;
    }
  };

  // Auto-save. Shortly after the last edit the project is written over the
  // stored project of the same name. An empty project is never written, so a
  // Reset leaves the project it cleared untouched in History.
  useEffect(() => {
    if (cablesLoading || circuitsLoading) return;
    if (cables.length === 0 && allCircuits.length === 0) return;

    const name = projectName || newProjectName();
    if (!projectName) {
      writeProjectName(mode, name);
      setProjectName(name);
    }

    cancelPendingAutoSave();
    autoSaveTimer.current = setTimeout(async () => {
      autoSaveTimer.current = null;
      try {
        await apiRequest("POST", `/api/${apiMode}/saves`, { name, overwrite: true });
        // Saves are staleTime: Infinity, so History needs a refetch to notice.
        await queryClient.refetchQueries({ queryKey: [`/api/${apiMode}/saves`] });
      } catch (err) {
        console.error("Auto-save failed:", err);
      }
    }, 800);

    return cancelPendingAutoSave;
  }, [cables, allCircuits, mainSpliceName, projectName, cablesLoading, circuitsLoading, apiMode, mode]);

  // Renaming the open project renames the project stored under the old name,
  // so the header and History never disagree.
  const commitProjectName = async () => {
    const next = tempProjectName.trim();
    setEditingProjectName(false);
    if (!next || next === projectName) return;

    const previous = projectName;
    openProject(next);
    try {
      await apiRequest("PATCH", `/api/${apiMode}/saves/rename`, { from: previous, to: next });
      await queryClient.refetchQueries({ queryKey: [`/api/${apiMode}/saves`] });
    } catch (err) {
      console.error("Could not rename the stored project:", err);
    }
  };

  const handleCableSelect = (cableId: string) => {
    setSelectedCableId(cableId);
    setActiveTab("input");
  };

  // Clicking a splice-tree node switches context
  const handleTreeNodeClick = (cableId: string) => {
    const cable = cables.find(c => c.id === cableId);
    if (!cable) return;
    if (cable.type === "Feed") {
      // Clicking a feed → go back to root context
      setContextCableId(null);
      setSelectedCableId(cableId);
      setActiveTab("input");
    } else {
      // Clicking a distribution → switch to its sub-splice context
      setContextCableId(cableId);
      setSelectedCableId(null);
      setActiveTab("input");
    }
  };

  // Safety: if the context cable is deleted, reset to root
  useEffect(() => {
    if (contextCableId !== null && !cables.find(c => c.id === contextCableId)) {
      setContextCableId(null);
      setSelectedCableId(null);
      setActiveTab("input");
    }
  }, [cables, contextCableId]);

  useEffect(() => {
    if (!scrollDetailsIntoView.current || !selectedCableId) return;
    if (!cables.some(c => c.id === selectedCableId)) return;
    scrollDetailsIntoView.current = false;
    cableDetailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectedCableId, cables]);

  // Sync mainSpliceName when mode changes
  useEffect(() => {
    const stored = localStorage.getItem(`spliceName-${mode}`) ?? "Main";
    setMainSpliceName(stored);
  }, [mode]);

  // Listen for floating stop button click during tutorial
  useEffect(() => {
    const handler = () => tutorialAbortRef.current?.abort();
    window.addEventListener("tutorial-stop", handler);
    return () => window.removeEventListener("tutorial-stop", handler);
  }, []);

  // Filter cables by the current splice context
  const contextCables = useMemo(() => {
    if (contextCableId === null) {
      // Root context: cables that live at the top level (no parent splice).
      // A cable's context is determined by parentCableId, never by its type —
      // so a Feed placed inside a sub-splice stays there instead of leaking here.
      return cables.filter(c => !c.parentCableId);
    }
    // Sub-splice context: the context cable (as feed) + its direct children
    // (both Feed and Distribution cables spliced into this sub-splice).
    const contextCable = cables.find(c => c.id === contextCableId);
    const children = cables.filter(c => c.parentCableId === contextCableId);
    return contextCable ? [contextCable, ...children] : children;
  }, [cables, contextCableId]);

  // Sort context cables: "Feed" first, then Distribution
  const sortedCables = useMemo(() => {
    const sortByName = (a: Cable, b: Cable) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

    const feeds = contextCables.filter(c => {
      if (contextCableId !== null && c.id === contextCableId) return true;
      return c.type === "Feed";
    }).sort(sortByName);
    const dists = contextCables.filter(c => {
      if (contextCableId !== null && c.id === contextCableId) return false;
      return c.type === "Distribution";
    }).sort(sortByName);
    return [...feeds, ...dists];
  }, [contextCables, contextCableId]);

  // Breadcrumb trail for sub-splice navigation
  const contextBreadcrumbs = useMemo(() => {
    const crumbs: Array<{ id: string | null; name: string }> = [
      { id: null, name: mainSpliceName || "Main Splice" }
    ];
    if (contextCableId === null) return crumbs;
    const chain: Cable[] = [];
    let current = cables.find(c => c.id === contextCableId);
    while (current) {
      chain.unshift(current);
      current = current.parentCableId
        ? cables.find(c => c.id === current!.parentCableId)
        : undefined;
    }
    for (const cable of chain) {
      crumbs.push({ id: cable.id, name: cable.spliceName ?? cable.name });
    }
    return crumbs;
  }, [cables, contextCableId, mainSpliceName]);

  const createCableMutation = useMutation({
    mutationFn: async ({ spliceCircuitIds: _spliceCircuitIds, ...data }: CableFormSubmit) => {
      const res = await apiRequest("POST", cablesEndpoint, data);
      return await res.json();
    },
    onSuccess: async (newCable: Cable & { circuitIds?: string[] }, variables: CableFormSubmit) => {
      if (newCable?.id) {
        const { circuitIds: _circuitIds, ...cable } = newCable;
        queryClient.setQueryData<Cable[]>([cablesEndpoint], (current = []) =>
          current.some(c => c.id === cable.id) ? current : [...current, cable]
        );
        setSelectedCableId(newCable.id);
        setActiveTab("input");
        scrollDetailsIntoView.current = true;
      }
      queryClient.invalidateQueries({ queryKey: [cablesEndpoint] });
      queryClient.invalidateQueries({ queryKey: [circuitsEndpoint] });
      setCableDialogOpen(false);
      toast({ title: "Cable created successfully" });
      if (newCable?.id && variables.spliceCircuitIds?.length) {
        const { circuitIds: _circuitIds, ...cable } = newCable;
        await spliceNewCableCircuits(cable, variables.spliceCircuitIds, apiMode);
      }
    },
    onError: (error: any) => {
      const errorMessage = error?.message || "Failed to create cable";
      toast({ title: errorMessage, variant: "destructive" });
    },
  });

  const updateCableMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: InsertCable }) => {
      return await apiRequest("PUT", `${cablesEndpoint}/${id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [cablesEndpoint] });
      queryClient.invalidateQueries({ queryKey: [circuitsEndpoint] });
      setCableDialogOpen(false);
      setEditingCable(null);
      toast({ title: "Cable updated successfully" });
    },
    onError: (error: any) => {
      const errorMessage = error?.message || "Failed to update cable";
      toast({ title: errorMessage, variant: "destructive" });
    },
  });

  const deleteCableMutation = useMutation({
    mutationFn: async (id: string) => {
      return await apiRequest("DELETE", `${cablesEndpoint}/${id}`, undefined);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [cablesEndpoint] });
      queryClient.invalidateQueries({ queryKey: [circuitsEndpoint] });
      toast({ title: "Cable deleted successfully" });
    },
    onError: (error: any) => {
      // If cable doesn't exist (404), still remove from UI
      if (error?.message?.includes("not found") || error?.message?.includes("404")) {
        queryClient.invalidateQueries({ queryKey: [cablesEndpoint] });
        queryClient.invalidateQueries({ queryKey: [circuitsEndpoint] });
        toast({ title: "Cable removed from display" });
      } else {
        toast({ title: "Failed to delete cable", variant: "destructive" });
      }
    },
  });

  const unspliceMutation = useMutation({
    mutationFn: async (circuitId: string) => {
      return await apiRequest("PATCH", `${circuitsEndpoint}/${circuitId}/toggle-spliced`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [circuitsEndpoint] });
    },
    onError: () => {
      toast({ title: "Failed to remove splice", variant: "destructive" });
    },
  });

  const resetMutation = useMutation({
    mutationFn: async () => {
      // Reset never saves. The project being cleared has already been
      // auto-saved under its own name, and a pending auto-save must not land
      // after the wipe and overwrite it with an empty project.
      cancelPendingAutoSave();
      return await apiRequest("DELETE", `/api/${apiMode}/reset`, undefined);
    },
    onSuccess: async () => {
      // Force refetch to clear the UI
      await queryClient.refetchQueries({ queryKey: [cablesEndpoint] });
      await queryClient.refetchQueries({ queryKey: [circuitsEndpoint] });
      await queryClient.refetchQueries({ queryKey: [`/api/${apiMode}/saves`] });
      setSelectedCableId(null);
      setContextCableId(null);
      setResetDialogOpen(false);
      // Clear splice name so fresh-start dialog appears again
      localStorage.removeItem(`spliceName-${mode}`);
      setMainSpliceName("");
      // Start fresh: the next change creates a new date/time-named project.
      writeProjectName(mode, "");
      setProjectName("");
      toast({ title: "All data has been reset" });
    },
    onError: () => {
      toast({ title: "Failed to reset data", variant: "destructive" });
    },
  });

  const updateCableSpliceNameMutation = useMutation({
    mutationFn: async ({ id, spliceName, name }: { id: string; spliceName?: string; name?: string }) => {
      const cable = cables.find(c => c.id === id)!;
      const payload: any = { ...cable };
      if (spliceName !== undefined) payload.spliceName = spliceName;
      if (name !== undefined) payload.name = name;
      return await apiRequest("PUT", `${cablesEndpoint}/${id}`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [cablesEndpoint] });
    },
  });

  // Enter (or create) a sub-splice from a cable. On first creation the source cable is
  // renamed with an "-F<n>" designation (e.g. d3 → D3-F4) since it now acts as a feed,
  // and any provided splice name is stored — both in a single cable update.
  const enterSubSplice = (cable: Cable, rawSpliceName: string) => {
    const spliceName = rawSpliceName.trim();
    const changes: { id: string; spliceName?: string; name?: string } = { id: cable.id };
    if (spliceName) changes.spliceName = spliceName;
    if (!isSubSpliceSource(cable, cables)) changes.name = sourceCableName(cable, cables);
    if (changes.spliceName !== undefined || changes.name !== undefined) {
      updateCableSpliceNameMutation.mutate(changes);
    }
    setContextCableId(cable.id);
    setSelectedCableId(null);
    setActiveTab("input");
    setPendingSpliceContextCable(null);
    setSpliceNamingDialogOpen(false);
  };

  const handleSaveClick = () => {
    setSaveFileName(projectName); // Default to the open project's name
    setSaveDialogOpen(true);
  };

  const handleSaveConfirm = async () => {
    const projectData = {
      mode: mode, // Store the current mode
      projectName,
      spliceName: mainSpliceName,
      cables,
      circuits: allCircuits,
    };

    const dataStr = JSON.stringify(projectData, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    
    // Use user-provided filename or default
    const filename = saveFileName.trim()
      ? `${saveFileName.trim()}.json`
      : `${projectName || `fiber-splice-project-${new Date().toISOString().replace(/[:.]/g, '-')}`}.json`;
    
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    setSaveDialogOpen(false);
    setSaveFileName("");
    
    toast({ 
      title: "Project saved", 
      description: `${cables.length} cable(s) and ${allCircuits.length} circuit(s) saved to file` 
    });
  };

  const handleLoad = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
        const text = await file.text();
        const projectData = JSON.parse(text);

        if (!projectData.cables || !projectData.circuits) {
          toast({ title: "Invalid project file format", variant: "destructive" });
          return;
        }

        // Detect the mode from the saved file (default to 'fiber' for backwards compatibility)
        const savedMode = projectData.mode || 'fiber';

        // Switch to the correct mode
        setMode(savedMode);

        // Use mode-specific database and API endpoints
        const { getDb } = await import("@/lib/db");
        const targetDb = getDb(savedMode);

        // Clear the mode-specific database first
        await apiRequest("DELETE", `/api/${savedMode}/reset`, undefined);

        // Restore cables and circuits to the correct mode's database
        await targetDb.cables.bulkAdd(projectData.cables);
        await targetDb.circuits.bulkAdd(projectData.circuits);

        // The opened file becomes the open project, so auto-save writes back
        // under its name instead of starting a new one.
        const loadedName = (typeof projectData.projectName === "string" && projectData.projectName.trim())
          || projectNameFromFile(file.name);
        writeProjectName(savedMode, loadedName);
        if (savedMode === mode) setProjectName(loadedName);

        // Older files carry no splice name; those simply keep the current one.
        if (typeof projectData.spliceName === "string" && projectData.spliceName.trim()) {
          localStorage.setItem(`spliceName-${savedMode}`, projectData.spliceName);
          if (savedMode === mode) setMainSpliceName(projectData.spliceName);
        }

        // Invalidate mode-specific queries to refresh the UI
        queryClient.invalidateQueries({ queryKey: [`/api/${savedMode}/cables`] });
        queryClient.invalidateQueries({ queryKey: [`/api/${savedMode}/circuits`] });
        queryClient.invalidateQueries({ queryKey: [`/api/${savedMode}/saves`] });

        toast({
          title: "Project loaded successfully",
          description: `${projectData.cables.length} cable(s) and ${projectData.circuits.length} circuit(s) restored to ${savedMode} mode`
        });
      } catch (error) {
        console.error("Load error:", error);
        toast({ title: "Failed to load project file", variant: "destructive" });
      }
    };
    input.click();
  };

  const handleCableSubmit = (data: CableFormSubmit) => {
    if (editingCable) {
      const { spliceCircuitIds: _spliceCircuitIds, ...cableData } = data;
      updateCableMutation.mutate({ id: editingCable.id, data: cableData });
    } else if (contextCableId) {
      // In a sub-splice context, every new cable — Feed or Distribution —
      // belongs to this sub-splice, so tie it to the context cable.
      createCableMutation.mutate({ ...data, parentCableId: contextCableId });
    } else {
      createCableMutation.mutate(data);
    }
  };


  const splicedCircuits = useMemo(() => {
    return allCircuits.filter((circuit) => {
      const cable = contextCables.find(c => c.id === circuit.cableId);
      if (!cable) return false;
      // In sub-splice context, context cable is treated as feed; exclude it
      if (contextCableId !== null && cable.id === contextCableId) return false;
      return circuit.isSpliced === 1 && cable.type === "Distribution";
    });
  }, [allCircuits, contextCables, contextCableId]);

  // Distribution cables in current context (excludes the context cable itself)
  const distributionCables = useMemo(() => {
    return contextCables.filter(c => {
      if (contextCableId !== null && c.id === contextCableId) return false;
      return c.type === "Distribution";
    });
  }, [contextCables, contextCableId]);

  // Feed cables in current context
  const feedCables = useMemo(() => {
    if (contextCableId !== null) {
      // The context cable acts as the primary feed (f1), plus any additional
      // Feed cables the user added directly to this sub-splice.
      const contextCable = cables.find(c => c.id === contextCableId);
      const feedChildren = cables.filter(c => c.parentCableId === contextCableId && c.type === "Feed");
      return contextCable ? [contextCable, ...feedChildren] : feedChildren;
    }
    return contextCables.filter(c => c.type === "Feed");
  }, [contextCables, contextCableId, cables]);

  const selectedCable = cables.find((c) => c.id === selectedCableId);

  // Cables always display under their own (unique) name — even the parent cable
  // that acts as the source inside its sub-splice. No generic "f1" aliasing.
  const displayName = (cable: Cable) => cable.name;

  const getCircuitRangeStart = (circuitId: string): number => {
    try {
      return parseCircuitIdParts(circuitId).rangeStart;
    } catch {
      const rangeStart = circuitId.split(',')[1]?.trim().split('-')[0];
      return parseInt(rangeStart ?? "", 10) || Number.MAX_SAFE_INTEGER;
    }
  };

  const compareByCircuitIdCount = (a: Circuit, b: Circuit) => {
    const aParts = a.circuitId.split(',');
    const bParts = b.circuitId.split(',');
    const aPrefix = aParts[0]?.trim() ?? "";
    const bPrefix = bParts[0]?.trim() ?? "";

    if (aPrefix !== bPrefix) return aPrefix.localeCompare(bPrefix);
    return getCircuitRangeStart(a.circuitId) - getCircuitRangeStart(b.circuitId);
  };

  const compareByDistributionRibbon = (a: Circuit, b: Circuit) => {
    const fiberCompare = (a.fiberStart || Number.MAX_SAFE_INTEGER) - (b.fiberStart || Number.MAX_SAFE_INTEGER);
    if (fiberCompare !== 0) return fiberCompare;

    const circuitCompare = compareByCircuitIdCount(a, b);
    if (circuitCompare !== 0) return circuitCompare;

    return (a.position ?? 0) - (b.position ?? 0);
  };

  const compareByFeedRibbon = (a: Circuit, b: Circuit) => {
    const aStart = a.feedFiberStart || a.fiberStart || Number.MAX_SAFE_INTEGER;
    const bStart = b.feedFiberStart || b.fiberStart || Number.MAX_SAFE_INTEGER;
    if (aStart !== bStart) return aStart - bStart;

    const circuitCompare = compareByCircuitIdCount(a, b);
    if (circuitCompare !== 0) return circuitCompare;

    return (a.position ?? 0) - (b.position ?? 0);
  };

  const spliceComparator = (mode: SpliceSortMode) =>
    mode === "feed" ? compareByFeedRibbon
      : mode === "dist" ? compareByDistributionRibbon
        : compareByCircuitIdCount;

  const getPrefixDistributionStart = (prefix: string, groupedByPrefix: Record<string, Circuit[]>) => {
    return Math.min(
      ...groupedByPrefix[prefix].map(circuit => circuit.fiberStart || Number.MAX_SAFE_INTEGER)
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <TutorialCursor x={cursorPos.x} y={cursorPos.y} visible={cursorPos.visible} clicking={cursorPos.clicking} />
      <header className="border-b">
        <div className="mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="shrink-0 text-xl font-semibold">Fiber Splice Manager</h1>
              {editingProjectName ? (
                <div className="flex items-center gap-1">
                  <span className="text-xl font-semibold text-muted-foreground">-</span>
                  <Input
                    value={tempProjectName}
                    onChange={(e) => setTempProjectName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitProjectName();
                      if (e.key === "Escape") setEditingProjectName(false);
                    }}
                    className="h-7 w-56 text-base font-semibold"
                    data-testid="input-project-name"
                    autoFocus
                  />
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={commitProjectName} data-testid="button-project-name-save">
                    <Check className="h-3 w-3" />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setEditingProjectName(false)}>
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ) : projectName ? (
                <HelpTip text="The project that is open. Every change auto-saves to it. Click to rename it — the stored project is renamed too." enabled={helpMode} side="bottom">
                  <button
                    className="group flex min-w-0 items-center gap-1.5 text-xl font-semibold text-muted-foreground transition-colors hover:text-primary"
                    onClick={() => {
                      setTempProjectName(projectName);
                      setEditingProjectName(true);
                    }}
                    data-testid="button-project-name"
                  >
                    <span className="truncate">{`- ${projectName}`}</span>
                    <Edit2 className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" />
                  </button>
                </HelpTip>
              ) : null}
            </div>
            <HelpTip text="Switch between fiber optic and copper cable splicing modes." enabled={helpMode} side="bottom">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <Phone className={mode === "copper" ? "h-4 w-4 text-primary" : "h-4 w-4 text-muted-foreground"} />
                  <Label htmlFor="mode-toggle" className="cursor-pointer text-sm font-medium">
                    Copper
                  </Label>
                </div>
                <ToggleSwitch
                  id="mode-toggle"
                  checked={mode === "fiber"}
                  onCheckedChange={(checked) => setMode(checked ? "fiber" : "copper")}
                />
                <div className="flex items-center gap-2">
                  <Label htmlFor="mode-toggle" className="cursor-pointer text-sm font-medium">
                    Fiber
                  </Label>
                  <Sparkles className={mode === "fiber" ? "h-4 w-4 text-primary" : "h-4 w-4 text-muted-foreground"} />
                </div>
              </div>
            </HelpTip>
            <div className="flex items-center gap-2">
              <HelpTip text="Run an interactive tutorial that demonstrates how to use the app step by step." enabled={helpMode || !tutorialRunning} side="bottom">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (tutorialRunning) {
                      tutorialAbortRef.current?.abort();
                      return;
                    }
                    setTutorialDialogOpen(true);
                  }}
                  className={tutorialRunning ? "animate-pulse" : ""}
                >
                  {tutorialRunning ? <X className="h-4 w-4 mr-1" /> : <Play className="h-4 w-4 mr-1" />}
                  {tutorialRunning ? "Stop" : "Tutorial"}
                </Button>
              </HelpTip>
              <HelpTip text={helpMode ? "Help mode is ON. Hover over any component to see what it does. Click to turn off." : "Turn on Help mode to see descriptions of each component when you hover over them."} enabled={true} side="bottom">
                <button
                  id="help-toggle"
                  role="switch"
                  aria-checked={helpMode}
                  onClick={() => setHelpMode(!helpMode)}
                  className={`relative inline-flex h-7 w-16 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${helpMode ? "bg-primary" : "bg-input"}`}
                >
                  <span className={`pointer-events-none absolute inset-0 flex items-center text-[10px] font-semibold transition-opacity ${helpMode ? "justify-start pl-2 text-primary-foreground opacity-100" : "opacity-0"}`}>
                    Help
                  </span>
                  <span className={`pointer-events-none absolute inset-0 flex items-center text-[10px] font-semibold transition-opacity ${!helpMode ? "justify-end pr-1.5 text-muted-foreground opacity-100" : "opacity-0"}`}>
                    Help
                  </span>
                  <span className={`pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform ${helpMode ? "translate-x-9" : "translate-x-0.5"}`} />
                </button>
              </HelpTip>
              <HelpTip text="Open a project file from disk. It becomes the open project and keeps auto-saving." enabled={helpMode} side="bottom">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLoad}
                  data-testid="button-open"
                >
                  <FolderOpen className="h-4 w-4 mr-2" />
                  Open
                </Button>
              </HelpTip>
              <HelpTip text="Export the open project to a JSON file on disk. Your work is already saved automatically." enabled={helpMode} side="bottom">
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleSaveClick}
                  data-testid="button-save"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export
                </Button>
              </HelpTip>
              <UndoButton
                mode={mode}
                helpMode={helpMode}
                onUndo={() => {
                  setMainSpliceName(localStorage.getItem(`spliceName-${mode}`) ?? "Main");
                  setSelectedCableId(null);
                }}
              />
              <HistoryButton
                mode={mode}
                helpMode={helpMode}
                onBrowse={handleLoad}
                onRestore={(save) => {
                  setMainSpliceName(localStorage.getItem(`spliceName-${mode}`) ?? "Main");
                  setSelectedCableId(null);
                  openProject(save.name);
                }}
              />
              <HelpTip text="Clear all cables and circuits to start fresh." enabled={helpMode} side="bottom">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setResetDialogOpen(true)}
                  data-testid="button-reset"
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Reset
                </Button>
              </HelpTip>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto px-4 py-6">

        {/* Splice Tree — always visible above tabs */}
        {cables.length > 0 && (
          <HelpTip text="Visual diagram of the cable hierarchy. Feed cables connect to distribution cables. Click a node to navigate to that splice." enabled={helpMode} side="bottom">
            <Collapsible
              open={spliceTreeOpen}
              onOpenChange={(open) => {
                setSpliceTreeOpen(open);
                localStorage.setItem(`spliceTreeOpen-${mode}`, String(open));
              }}
              className="mb-6 border rounded-lg p-4 bg-muted/30"
            >
              {/* Header row: the trigger fills it, with Share pinned to the end
                  so tapping Share never toggles the panel. */}
              <div className="flex items-center gap-2 mb-1 border-b pb-2">
                <CollapsibleTrigger className="flex items-center gap-1 flex-1 min-w-0 text-left text-base font-bold text-foreground hover:text-primary transition-colors">
                  <ChevronDown className={`h-4 w-4 transition-transform ${spliceTreeOpen ? '' : '-rotate-90'}`} />
                  Splice Tree
                </CollapsibleTrigger>
                <QrShareButton
                  mode={mode}
                  cables={cables}
                  circuits={allCircuits}
                  spliceName={mainSpliceName}
                  helpMode={helpMode}
                />
              </div>
              <CollapsibleContent>
                <SpliceTree
                  cables={cables}
                  circuits={allCircuits}
                  selectedCableId={
                    selectedCable?.type === "Feed"
                      ? selectedCableId
                      : contextCableId === null
                        ? (cables.find(c => c.type === "Feed")?.id ?? null)
                        : null
                  }
                  contextCableId={contextCableId}
                  mainSpliceName={mainSpliceName}
                  onNodeClick={handleTreeNodeClick}
                  onAddSplice={(cable) => {
                    setPendingSpliceContextCable(cable);
                    setSpliceNamingInput(cable.spliceName ?? "");
                    setSpliceNamingContext("sub");
                    setSpliceNamingDialogOpen(true);
                  }}
                />
              </CollapsibleContent>
            </Collapsible>
          </HelpTip>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          {/* Splice navigation panel — bordered like Splice Tree */}
          <div className="mb-6 border rounded-lg p-4 bg-muted/30">
            {/* Splice name title — styled like Splice Tree header */}
            {cables.length > 0 && (
              <div className="w-full mb-1 border-b pb-2">
                {contextCableId === null ? (
                  <div className="flex items-center gap-1">
                    {editingMainSpliceName ? (
                      <>
                        <Input
                          value={tempMainSpliceName}
                          onChange={e => setTempMainSpliceName(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === "Enter") {
                              const name = tempMainSpliceName.trim() || "Main Splice";
                              localStorage.setItem(`spliceName-${mode}`, name);
                              setMainSpliceName(name);
                              setEditingMainSpliceName(false);
                            }
                            if (e.key === "Escape") setEditingMainSpliceName(false);
                          }}
                          className="h-7 w-48 text-base font-bold"
                          autoFocus
                        />
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
                          onClick={() => {
                            const name = tempMainSpliceName.trim() || "Main Splice";
                            localStorage.setItem(`spliceName-${mode}`, name);
                            setMainSpliceName(name);
                            setEditingMainSpliceName(false);
                          }}>
                          <Check className="h-3 w-3" />
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
                          onClick={() => setEditingMainSpliceName(false)}>
                          <X className="h-3 w-3" />
                        </Button>
                      </>
                    ) : (
                      <HelpTip text="The name of this splice. Click to rename it." enabled={helpMode} side="bottom">
                        <button
                          className="flex items-center gap-1.5 text-base font-bold text-foreground hover:text-primary transition-colors group"
                          onClick={() => {
                            setTempMainSpliceName(mainSpliceName);
                            setEditingMainSpliceName(true);
                          }}
                        >
                          {(mainSpliceName || "Main") + " Splice"}
                          <Edit2 className="h-3 w-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                        </button>
                      </HelpTip>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1">
                    {(() => {
                      const contextCable = cables.find(c => c.id === contextCableId);
                      const currentName = contextCable?.spliceName ?? contextCable?.name ?? "Splice";
                      return (
                        <button
                          className="flex items-center gap-1.5 text-base font-bold text-foreground hover:text-primary transition-colors group"
                          onClick={() => {
                            if (!contextCable) return;
                            setPendingSpliceContextCable(contextCable);
                            setSpliceNamingInput(contextCable.spliceName ?? "");
                            setSpliceNamingContext("sub");
                            setSpliceNamingDialogOpen(true);
                          }}
                        >
                          {currentName + " Splice"}
                          <Edit2 className="h-3 w-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                        </button>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
            {/* Tab Navigation */}
            {(() => {
              const uniquePrefixes = new Set<string>();
              splicedCircuits.forEach(circuit => {
                const parts = circuit.circuitId.split(',');
                const prefix = parts[0]?.trim();
                if (prefix) uniquePrefixes.add(prefix);
              });
              const groupedByPrefix: Record<string, Circuit[]> = {};
              splicedCircuits.forEach(circuit => {
                const parts = circuit.circuitId.split(',');
                const prefix = parts[0]?.trim();
                if (!prefix) return;
                if (!groupedByPrefix[prefix]) groupedByPrefix[prefix] = [];
                groupedByPrefix[prefix].push(circuit);
              });
              const prefixArray = Array.from(uniquePrefixes).sort((a, b) => {
                const distributionCompare = getPrefixDistributionStart(a, groupedByPrefix) - getPrefixDistributionStart(b, groupedByPrefix);
                if (distributionCompare !== 0) return distributionCompare;
                const circuitCompare = getCircuitRangeStart(groupedByPrefix[a][0]?.circuitId ?? "") - getCircuitRangeStart(groupedByPrefix[b][0]?.circuitId ?? "");
                if (circuitCompare !== 0) return circuitCompare;
                return a.localeCompare(b);
              });
              // Feed cables get "Splice by Cable" tabs in every context, including
              // sub-splices (where the context cable acts as the feed / source).
              const firstSpliceTab = prefixArray.length > 0
                ? `prefix-splice-${prefixArray[0]}`
                : distributionCables[0]
                  ? `splice-${distributionCables[0].id}`
                  : feedCables[0]
                    ? `feed-splice-${feedCables[0].id}`
                    : "input";
              const hasSpliceMapping = prefixArray.length > 0 || distributionCables.length > 0 || feedCables.length > 0;
              const isSpliceMappingActive = activeTab !== "input";

              return (
                <div className="space-y-3">
                  <TabsList data-testid="tabs-main" className="h-auto min-h-10 w-full max-w-full items-end justify-start gap-2 overflow-x-auto bg-transparent p-0 pb-1">
                    {prefixArray.length > 0 && (
                      <HelpTip text="View splice details grouped by circuit ID prefix. Each chip opens the splices sharing that prefix." enabled={helpMode} side="bottom">
                        <div className="inline-flex flex-col">
                          <div className="text-center border-x-2 border-border bg-muted/30 px-6 py-1 rounded-t mb-2">
                            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
                              Splice by ID
                            </h3>
                          </div>
                          <div className="inline-flex gap-1">
                            {prefixArray.map(prefix => (
                              <Button
                                key={`prefix-${prefix}`}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="gap-1"
                                onClick={() => { setSpliceMappingCableId(prefix); setSpliceMappingType("prefix"); }}
                                data-testid={`tab-prefix-splice-${prefix}`}
                              >
                                <Layers className="h-4 w-4" />
                                {prefix}
                              </Button>
                            ))}
                          </div>
                        </div>
                      </HelpTip>
                    )}

                    {(distributionCables.length > 0 || feedCables.length > 0) && (
                      <HelpTip text="View splice details organized by cable. Each chip opens that cable's splice mapping." enabled={helpMode} side="bottom">
                        <div className="inline-flex flex-col">
                          <div className="text-center border-x-2 border-border bg-muted/30 px-6 py-1 rounded-t mb-2">
                            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
                              Splice by Cable
                            </h3>
                          </div>
                          <div className="inline-flex gap-1">
                            {distributionCables.map((distCable) => (
                              <Button
                                key={distCable.id}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="gap-1"
                                onClick={() => { setSpliceMappingCableId(distCable.id); setSpliceMappingType("dist"); }}
                                data-testid={`tab-splice-${distCable.id}`}
                              >
                                <CableIcon className="h-4 w-4 text-sky-400" />
                                {distCable.name}
                              </Button>
                            ))}
                            {feedCables.map((feedCable) => (
                              <Button
                                key={`feed-${feedCable.id}`}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="gap-1"
                                onClick={() => { setSpliceMappingCableId(feedCable.id); setSpliceMappingType("feed"); }}
                                data-testid={`tab-feed-splice-${feedCable.id}`}
                              >
                                <CableIcon className="h-4 w-4 text-green-600 dark:text-green-400" />
                                {displayName(feedCable)}
                              </Button>
                            ))}
                          </div>
                        </div>
                      </HelpTip>
                    )}
                  </TabsList>
                </div>
              );
            })()}
          </div>

          <TabsContent value="input" className="space-y-4">
            <div className="border rounded-lg p-4 bg-muted/30">
              <div className="flex flex-wrap items-start gap-2">
                {cablesLoading ? (
                  <div className="text-muted-foreground">Loading cables...</div>
                ) : sortedCables.length === 0 ? (
                  <div className="text-muted-foreground" data-testid="text-no-cables">
                    No cables yet. Add a cable to get started.
                  </div>
                ) : (
                  sortedCables.map((cable) => {
                    const cableCircuits = allCircuits.filter(c => c.cableId === cable.id);
                    const totalFibers = cableCircuits.reduce((sum, c) => sum + (c.fiberEnd - c.fiberStart + 1), 0);
                    const isValid = totalFibers === cable.fiberCount;
                    const isContextFeedCable = contextCableId !== null && cable.id === contextCableId;
                    const typeColorClass = !isValid
                      ? "bg-red-100 dark:bg-red-950/50 hover:bg-red-200 dark:hover:bg-red-900/50"
                      : (cable.type === "Feed" || isContextFeedCable)
                        ? "bg-green-100 dark:bg-green-950/50 hover:bg-green-200 dark:hover:bg-green-900/50"
                        : "bg-blue-100 dark:bg-blue-950/50 hover:bg-blue-200 dark:hover:bg-blue-900/50";
                    return (
                      <div key={cable.id} className="flex flex-col gap-0.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCableSelect(cable.id)}
                          className={`flex items-center gap-2 ${typeColorClass} ${selectedCableId === cable.id ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`}
                          data-testid={`button-cable-${cable.id}`}
                        >
                          <CableIcon className="h-4 w-4" />
                          <span>{displayName(cable)}</span>
                          <span className="text-xs opacity-70">({cable.fiberCount})</span>
                          <span className={`ml-1 text-xs px-1.5 py-0.5 rounded ${isValid ? 'bg-green-500/20 text-green-600 dark:text-green-400' : 'bg-red-500/20 text-red-600 dark:text-red-400'}`}>
                            {isValid ? 'Pass' : 'Fail'}
                          </span>
                        </Button>
                        {cable.type === "Distribution" && cable.id !== contextCableId && (
                          <HelpTip text="Create a sub-splice from this distribution cable. The cable becomes the feed in the new splice." enabled={helpMode} side="bottom">
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-dashed text-xs h-7"
                              data-testid={`button-add-splice-${cable.id}`}
                              onClick={() => {
                                setPendingSpliceContextCable(cable);
                                setSpliceNamingInput(cable.spliceName ?? "");
                                setSpliceNamingContext("sub");
                                setSpliceNamingDialogOpen(true);
                              }}
                            >
                              <Plus className="h-3 w-3 mr-1" />
                              Add Splice
                            </Button>
                          </HelpTip>
                        )}
                      </div>
                    );
                  })
                )}
                <HelpTip text="Add a new feed or distribution cable to this splice." enabled={helpMode} side="bottom">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { setEditingCable(null); setCableDialogOpen(true); }}
                    data-testid="button-add-cable"
                    className="border-dashed"
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add Cable
                  </Button>
                </HelpTip>
              </div>
            </div>

              <div ref={cableDetailsRef}>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-4 py-3">
                    <HelpTip text="Details for the selected cable including type, fiber count, and circuit assignments." enabled={helpMode} side="bottom">
                      <CardTitle className="text-base font-bold">
                        {selectedCable ? `Cable: ${displayName(selectedCable)}` : "Select a cable"}
                      </CardTitle>
                    </HelpTip>
                    {selectedCable && (
                      <div className="flex items-center gap-2">
                        <HelpTip text="Edit this cable's name, type, fiber count, and other details." enabled={helpMode} side="bottom">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingCable(selectedCable);
                              setCableDialogOpen(true);
                            }}
                            data-testid="button-edit-cable"
                          >
                            <Edit2 className="h-4 w-4 mr-1" />
                            Edit
                          </Button>
                        </HelpTip>
                        <HelpTip text="Permanently remove this cable and all its circuits." enabled={helpMode} side="bottom">
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              deleteCableMutation.mutate(selectedCable.id);
                              setSelectedCableId(null);
                            }}
                            data-testid="button-delete-cable"
                          >
                            <Trash2 className="h-4 w-4 mr-1" />
                            Delete
                          </Button>
                        </HelpTip>
                      </div>
                    )}
                  </CardHeader>
                  <CardContent className="pt-0 pb-3 px-2 sm:px-6">
                    {selectedCable ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground">Type:</span>
                            {editingType ? (
                              <>
                                <select
                                  value={tempType}
                                  onChange={(e) => setTempType(e.target.value as "Feed" | "Distribution")}
                                  className="ml-2 px-2 py-1 border rounded text-sm"
                                  data-testid="select-edit-type"
                                  autoFocus
                                >
                                  <option value="Feed">Feed</option>
                                  <option value="Distribution">Distribution</option>
                                </select>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6"
                                  onClick={() => {
                                    updateCableMutation.mutate({
                                      id: selectedCable.id,
                                      data: {
                                        name: selectedCable.name,
                                        fiberCount: selectedCable.fiberCount,
                                        type: tempType,
                                      }
                                    });
                                    setEditingType(false);
                                  }}
                                  data-testid="button-save-type"
                                >
                                  <Check className="h-3 w-3" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6"
                                  onClick={() => setEditingType(false)}
                                  data-testid="button-cancel-type"
                                >
                                  <X className="h-3 w-3" />
                                </Button>
                              </>
                            ) : (
                              <>
                                <span className="ml-2 font-medium">{selectedCable.type}</span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6"
                                  onClick={() => {
                                    setTempType(selectedCable.type as "Feed" | "Distribution");
                                    setEditingType(true);
                                  }}
                                  data-testid="button-edit-type"
                                >
                                  <Edit2 className="h-3 w-3" />
                                </Button>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground">Cable Size:</span>
                            {editingSize ? (
                              <>
                                <Input
                                  type="number"
                                  value={tempSize}
                                  onChange={(e) => setTempSize(parseInt(e.target.value) || 0)}
                                  className="ml-2 h-8 w-24 px-2 py-1 text-sm font-mono"
                                  data-testid="input-edit-size"
                                  autoFocus
                                  min="12"
                                  step="12"
                                />
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6"
                                  onClick={() => {
                                    updateCableMutation.mutate({
                                      id: selectedCable.id,
                                      data: {
                                        name: selectedCable.name,
                                        fiberCount: tempSize,
                                        type: selectedCable.type as "Feed" | "Distribution",
                                      }
                                    });
                                    setEditingSize(false);
                                  }}
                                  data-testid="button-save-size"
                                >
                                  <Check className="h-3 w-3" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6"
                                  onClick={() => setEditingSize(false)}
                                  data-testid="button-cancel-size"
                                >
                                  <X className="h-3 w-3" />
                                </Button>
                              </>
                            ) : (
                              <>
                                <span className="ml-2 font-mono font-medium">{selectedCable.fiberCount}</span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6"
                                  onClick={() => {
                                    setTempSize(selectedCable.fiberCount);
                                    setEditingSize(true);
                                  }}
                                  data-testid="button-edit-size"
                                >
                                  <Edit2 className="h-3 w-3" />
                                </Button>
                              </>
                            )}
                          </div>
                          {mode === "fiber" && (
                            <div className="flex items-center gap-2">
                              <Label htmlFor="micro-fiber-cable-toggle" className="text-muted-foreground">Micro Fiber:</Label>
                              <Switch
                                id="micro-fiber-cable-toggle"
                                checked={selectedCable.microFiber === 1}
                                onCheckedChange={(checked) => {
                                  updateCableMutation.mutate({
                                    id: selectedCable.id,
                                    data: {
                                      name: selectedCable.name,
                                      fiberCount: selectedCable.fiberCount,
                                      type: selectedCable.type as "Feed" | "Distribution",
                                      microFiber: checked ? 1 : 0,
                                    },
                                  });
                                }}
                                data-testid="switch-micro-fiber-cable"
                              />
                              {selectedCable.microFiber === 1 && (
                                <span className="text-xs text-muted-foreground">36/tube · {Math.ceil(selectedCable.fiberCount / MICRO_TUBE_SIZE)} tubes</span>
                              )}
                            </div>
                          )}
                        </div>


                        <CircuitManagement cable={selectedCable} mode={mode} isContextFeed={contextCableId !== null && selectedCable?.id === contextCableId} helpMode={helpMode} />
                      </div>
                    ) : (
                      <div className="text-center py-12 text-muted-foreground">
                        Select a cable from the list to view details
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
          </TabsContent>

          {/* Dynamic TabsContent for each unique circuit ID prefix - sorted by range */}
          {(() => {
            // Group all spliced circuits by their circuit ID prefix
            const groupedByPrefix: Record<string, Circuit[]> = {};
            splicedCircuits.forEach(circuit => {
              const parts = circuit.circuitId.split(',');
              const prefix = parts[0]?.trim() || 'Unknown';
              if (!groupedByPrefix[prefix]) {
                groupedByPrefix[prefix] = [];
              }
              groupedByPrefix[prefix].push(circuit);
            });
            
            const prefixes = Object.keys(groupedByPrefix).sort((a, b) => {
              const distributionCompare = getPrefixDistributionStart(a, groupedByPrefix) - getPrefixDistributionStart(b, groupedByPrefix);
              if (distributionCompare !== 0) return distributionCompare;
              const circuitCompare = getCircuitRangeStart(groupedByPrefix[a][0]?.circuitId ?? "") - getCircuitRangeStart(groupedByPrefix[b][0]?.circuitId ?? "");
              if (circuitCompare !== 0) return circuitCompare;
              return a.localeCompare(b);
            });
            
            // Fiber optic color codes (12 colors, repeating pattern)
            const fiberColors = [
              { name: "blue", bg: "bg-blue-500", text: "text-white", colorClass: "text-blue-500" },
              { name: "orange", bg: "bg-orange-500", text: "text-white", colorClass: "text-orange-500" },
              { name: "green", bg: "bg-green-600", text: "text-white", colorClass: "text-green-600" },
              { name: "brown", bg: "bg-amber-700", text: "text-white", colorClass: "text-amber-700" },
              { name: "slate", bg: "bg-slate-500", text: "text-white", colorClass: "text-slate-500" },
              { name: "white", bg: "bg-white", text: "text-black", colorClass: "text-black", ribbonBg: "bg-white", ribbonText: "text-black", ribbonBorder: "border-black" },
              { name: "red", bg: "bg-red-600", text: "text-white", colorClass: "text-red-600" },
              { name: "black", bg: "bg-black", text: "text-white", colorClass: "text-gray-400", ribbonBg: "bg-black", ribbonText: "text-gray-400", ribbonBorder: "border-black" },
              { name: "yellow", bg: "bg-yellow-400", text: "text-black", colorClass: "text-yellow-500" },
              { name: "violet", bg: "bg-purple-600", text: "text-white", colorClass: "text-purple-600" },
              { name: "pink", bg: "bg-pink-500", text: "text-white", colorClass: "text-pink-500" },
              { name: "aqua", bg: "bg-cyan-400", text: "text-black", colorClass: "text-cyan-500" },
            ];
            
            // Micro-fiber is a property of the CABLE, not a view mode: a micro cable counts
            // 36 to a tube, a standard cable 12 to a ribbon, so each side of a splice row
            // is measured and coloured by its own cable.
            const getRibbonNumber = (fiber: number, unit: number = 12) => Math.ceil(fiber / unit);
            const getFiberPositionInRibbon = (fiber: number, unit: number = 12) => ((fiber - 1) % unit) + 1;
            const getColorForStrand = (strand: number, micro = false) => micro ? getMicroStrandColor(strand) : fiberColors[(strand - 1) % 12];
            const getColorForRibbon = (ribbon: number) => fiberColors[(ribbon - 1) % 12];
            // Outline-style ribbon chip: tinted border + text, with solid fills only
            // for white and black, which would otherwise be unreadable.
            const ribbonBadge = (color: { colorClass: string; ribbonBg?: string; ribbonText?: string; ribbonBorder?: string }, label: string, tube?: { hex: string }) => {
                // A tube colour, when present, is drawn as the chip outline.
                const outline = tube ? { borderColor: tube.hex, borderWidth: "2px" } : undefined;
                if (color.ribbonBg) {
                  return <span className={`inline-block px-0.5 rounded border ${tube ? "" : color.ribbonBorder} ${color.ribbonBg} ${color.ribbonText} font-mono font-semibold text-xs`} style={outline}>{label}</span>;
                }
                return <span className={`inline-block px-0.5 rounded border font-mono font-semibold text-xs ${color.colorClass}`} style={outline ?? { borderColor: "currentColor" }}>{label}</span>;
              };
              // On a micro cable the ribbon chip is outlined in its tube's colour, so the
              // tube reads off the same badge instead of needing its own chip.
              const tubeColorOf = (micro: boolean, fiber: number) =>
                  micro ? getMicroTubeColor(getMicroTubeNumber(fiber)) : undefined;
            const StrandBadge = ({ n, micro }: { n: number; micro: boolean }) => {
              const c = getColorForStrand(n, micro);
              return (
                <span className={`inline-flex items-center px-0.5 rounded border border-black ${c.bg} ${c.text} font-mono font-semibold text-xs`}>
                  {n}{micro && <RingMarks count={getMicroRingCount(n)} />}
                </span>
              );
            };
            
            return prefixes.map(prefix => {
              // Row order follows the per-table sort choice (ribbon or circuit ID)
              const prefixSortKey = `prefix-${prefix}`;
              const prefixSort = getSpliceSort(prefixSortKey, "circuit");
              const prefixCircuits = [...groupedByPrefix[prefix]].sort(spliceComparator(prefixSort));

              // Calculate total rows by actually counting them
              let totalSpliceRows = 0;
              console.log(`[SPLICE COUNT] Prefix: ${prefix}, Circuits:`, prefixCircuits.length);
              prefixCircuits.forEach((circuit, idx) => {
                const feedCableUnits = circuit.feedCableId ? cables.find((c) => c.id === circuit.feedCableId) : undefined;
                const distCableUnits = cables.find((c) => c.id === circuit.cableId);
                const feedMicro = feedCableUnits?.microFiber === 1;
                const distMicro = distCableUnits?.microFiber === 1;
                const feedUnit = feedMicro ? MICRO_TUBE_SIZE : 12;
                const distUnit = distMicro ? MICRO_TUBE_SIZE : 12;
                const feedFiberStart = circuit.feedFiberStart || circuit.fiberStart;
                const feedFiberEnd = circuit.feedFiberEnd || circuit.fiberEnd;
                console.log(`[SPLICE COUNT] Circuit ${idx} (${circuit.circuitId}): feedFiberStart=${feedFiberStart}, feedFiberEnd=${feedFiberEnd}`);

                if (!feedFiberStart || !feedFiberEnd) {
                  totalSpliceRows++;
                  return;
                }

                if (useRibbonView) {
                  const distFiberStart = circuit.fiberStart;
                  const distFiberEnd = circuit.fiberEnd;

                  let currentDistFiber = distFiberStart;
                  let currentFeedFiber = feedFiberStart;
                  let rowsForThisCircuit = 0;

                  while (currentDistFiber <= distFiberEnd) {
                    const currentDistRibbon = getRibbonNumber(currentDistFiber);
                    const currentFeedRibbon = getRibbonNumber(currentFeedFiber);

                    const distRibbonEnd = currentDistRibbon * 12;
                    const distSegmentEnd = Math.min(distRibbonEnd, distFiberEnd);
                    const feedRibbonEnd = currentFeedRibbon * 12;
                    const feedSegmentEnd = Math.min(feedRibbonEnd, feedFiberEnd);

                    const distFiberCount = distSegmentEnd - currentDistFiber + 1;
                    const feedFiberCount = feedSegmentEnd - currentFeedFiber + 1;
                    const segmentFiberCount = Math.min(distFiberCount, feedFiberCount);

                    rowsForThisCircuit++;
                    totalSpliceRows++;

                    currentDistFiber += segmentFiberCount;
                    currentFeedFiber += segmentFiberCount;
                  }
                  console.log(`[SPLICE COUNT] Circuit ${idx} generated ${rowsForThisCircuit} rows`);
                } else {
                  totalSpliceRows += (feedFiberEnd - feedFiberStart + 1);
                }
              });
              console.log(`[SPLICE COUNT] Total rows for prefix ${prefix}: ${totalSpliceRows}`);

              return (
                <Dialog
                    key={`prefix-${prefix}`}
                    open={spliceMappingCableId === prefix && spliceMappingType === "prefix"}
                    onOpenChange={(open) => { if (!open) setSpliceMappingCableId(null); }}
                  >
                    <DialogContent fullscreen aria-describedby={undefined} className="px-1 pt-8 pb-12 gap-0 overflow-y-auto [&>button]:hidden flex flex-col">
                      <DialogTitle className="text-center text-sm font-semibold pl-16">{prefix} Splice</DialogTitle>
                      <div className="overflow-x-auto flex-1">
                      {prefixCircuits.length === 0 ? (
                        <div className="text-center py-12 text-muted-foreground" data-testid={`text-no-prefix-splices-${prefix}`}>
                          No circuits marked as spliced for {prefix}.
                        </div>
                      ) : (
                        <div className="w-full max-w-full overflow-x-auto rounded-md border">
                          <Table className="text-xs w-full">
                            <TableHeader>
                              <TableRow className="bg-muted/50">
                                <TableHead rowSpan={3} className="text-center font-semibold py-0 px-0.5 whitespace-nowrap align-middle w-16">#</TableHead>
                                <TableHead colSpan={useRibbonView ? 2 : 3} rowSpan={2} className="text-center font-semibold bg-green-100 dark:bg-green-950/50 py-0 px-0.5 align-middle">Feed</TableHead>
                                <TableHead className="text-center py-0 px-0.5">
                                  <div className="flex items-center justify-center gap-1">
                                    <Label htmlFor={`view-toggle-prefix-${prefix}`} className="text-xs text-muted-foreground">Strands</Label>
                                    <Switch
                                      id={`view-toggle-prefix-${prefix}`}
                                      checked={useRibbonView}
                                      onCheckedChange={setUseRibbonView}
                                      data-testid={`switch-view-mode-prefix-${prefix}`}
                                      className="scale-75"
                                    />
                                    <Label htmlFor={`view-toggle-prefix-${prefix}`} className="text-xs text-muted-foreground">Ribbons</Label>
                                  </div>
                                </TableHead>
                                <TableHead colSpan={useRibbonView ? 2 : 3} rowSpan={2} className="text-center font-semibold bg-blue-100 dark:bg-blue-950/50 py-0 px-0.5 align-middle">Distribution</TableHead>
                              </TableRow>
                              <TableRow className="bg-muted/50">
                                <TableHead className="text-center font-semibold py-0 px-0.5 whitespace-nowrap">Splices : {totalSpliceRows}</TableHead>
                              </TableRow>
                              <TableRow>
                                <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Cable</TableHead>
                                <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                  <SpliceSortHeader
                                    label="Ribbon"
                                    mode="feed"
                                    value={prefixSort}
                                    onChange={(mode) => setSpliceSort(prefixSortKey, mode)}
                                    idPrefix={prefixSortKey}
                                  />
                                </TableHead>
                                {!useRibbonView && <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Strand</TableHead>}
                                <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                  <SpliceSortHeader
                                    label="Circuit"
                                    mode="circuit"
                                    value={prefixSort}
                                    onChange={(mode) => setSpliceSort(prefixSortKey, mode)}
                                    idPrefix={prefixSortKey}
                                  />
                                </TableHead>
                                {!useRibbonView && <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Strand</TableHead>}
                                <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                  <SpliceSortHeader
                                    label="Ribbon"
                                    mode="dist"
                                    value={prefixSort}
                                    onChange={(mode) => setSpliceSort(prefixSortKey, mode)}
                                    idPrefix={prefixSortKey}
                                  />
                                </TableHead>
                                <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Cable</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {(() => {
                                // Group circuits by cable pair (feedCableId:cableId)
                                const pairGroups = new Map<string, typeof prefixCircuits>();
                                prefixCircuits.forEach(circuit => {
                                  const key = `${circuit.feedCableId ?? 'none'}:${circuit.cableId}`;
                                  if (!pairGroups.has(key)) pairGroups.set(key, []);
                                  pairGroups.get(key)!.push(circuit);
                                });

                                // Alternating shade still follows the cable pair, but the rows
                                // themselves stay in the chosen sort order.
                                const pairBgColors = new Map<string, string>();
                                Array.from(pairGroups.keys()).forEach((key, idx) => {
                                  pairBgColors.set(key, idx % 2 === 0
                                    ? "bg-white dark:bg-background"
                                    : "bg-gray-200 dark:bg-muted/50");
                                });

                                const allRows: React.ReactNode[] = [];
                                let rowNumber = 0;
                                prefixCircuits.forEach((circuit) => {
                                  const feedCableUnits = circuit.feedCableId ? cables.find((c) => c.id === circuit.feedCableId) : undefined;
                                  const distCableUnits = cables.find((c) => c.id === circuit.cableId);
                                  const feedMicro = feedCableUnits?.microFiber === 1;
                                  const distMicro = distCableUnits?.microFiber === 1;
                                  const feedUnit = feedMicro ? MICRO_TUBE_SIZE : 12;
                                  const distUnit = distMicro ? MICRO_TUBE_SIZE : 12;
                                    const distributionCable = cables.find((c) => c.id === circuit.cableId);
                                    const feedCable = circuit.feedCableId ? cables.find((c) => c.id === circuit.feedCableId) : undefined;
                                    const rowBgColor = pairBgColors.get(`${circuit.feedCableId ?? 'none'}:${circuit.cableId}`) ?? "bg-white dark:bg-background";

                                    if (!feedCable) {
                                      rowNumber++;
                                      allRows.push(
                                        <TableRow key={circuit.id} className={rowBgColor}>
                                          <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                          <TableCell colSpan={useRibbonView ? 4 : 6} className="text-center text-muted-foreground">
                                            Circuit {circuit.circuitId} - No feed cable selected.
                                          </TableCell>
                                        </TableRow>
                                      );
                                      return;
                                    }

                                    const circuitIdParts = circuit.circuitId.split(',');
                                    const circuitPrefix = circuitIdParts[0] || "";
                                    const circuitRange = circuitIdParts[1] || "";
                                    const rangeParts = circuitRange.split('-');

                                    if (rangeParts.length !== 2 || !rangeParts[0] || !rangeParts[1]) {
                                      rowNumber++;
                                      allRows.push(
                                        <TableRow key={circuit.id} className={rowBgColor}>
                                          <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                          <TableCell colSpan={useRibbonView ? 4 : 6} className="text-center text-muted-foreground">
                                            Circuit {circuit.circuitId} - Invalid format.
                                          </TableCell>
                                        </TableRow>
                                      );
                                      return;
                                    }

                                    const rangeStart = parseInt(rangeParts[0].trim());
                                    const rangeEnd = parseInt(rangeParts[1].trim());

                                    if (isNaN(rangeStart) || isNaN(rangeEnd)) {
                                      rowNumber++;
                                      allRows.push(
                                        <TableRow key={circuit.id} className={rowBgColor}>
                                          <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                          <TableCell colSpan={useRibbonView ? 4 : 6} className="text-center text-muted-foreground">
                                            Circuit {circuit.circuitId} - Invalid range.
                                          </TableCell>
                                        </TableRow>
                                      );
                                      return;
                                    }

                                    if (useRibbonView) {
                                      const distFiberStart = circuit.fiberStart;
                                      const distFiberEnd = circuit.fiberEnd;
                                      const feedFiberStart = circuit.feedFiberStart || circuit.fiberStart;
                                      const feedFiberEnd = circuit.feedFiberEnd || circuit.fiberEnd;

                                      if (!distFiberStart || !distFiberEnd || !feedFiberStart || !feedFiberEnd) {
                                        rowNumber++;
                                        allRows.push(
                                          <TableRow key={circuit.id} className={rowBgColor}>
                                            <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                            <TableCell colSpan={4} className="text-center text-muted-foreground">
                                              Circuit {circuit.circuitId} - Invalid fiber positions.
                                            </TableCell>
                                          </TableRow>
                                        );
                                        return;
                                      }

                                      let currentDistFiber = distFiberStart;
                                      let currentFeedFiber = feedFiberStart;

                                      while (currentDistFiber <= distFiberEnd) {
                                        const currentDistRibbon = getRibbonNumber(currentDistFiber);
                                        const currentFeedRibbon = getRibbonNumber(currentFeedFiber);
                                        const distRibbonEnd = currentDistRibbon * 12;
                                        const distSegmentEnd = Math.min(distRibbonEnd, distFiberEnd);
                                        const feedRibbonEnd = currentFeedRibbon * 12;
                                        const feedSegmentEnd = Math.min(feedRibbonEnd, feedFiberEnd);
                                        const distFiberCount = distSegmentEnd - currentDistFiber + 1;
                                        const feedFiberCount = feedSegmentEnd - currentFeedFiber + 1;
                                        const segmentFiberCount = Math.min(distFiberCount, feedFiberCount);
                                        const fiberOffset = currentDistFiber - distFiberStart;
                                        const circuitStart = rangeStart + fiberOffset;
                                        const circuitEnd = circuitStart + segmentFiberCount - 1;
                                        const distStrandStart = getFiberPositionInRibbon(currentDistFiber, distUnit);
                                        const distStrandEnd = getFiberPositionInRibbon(currentDistFiber + segmentFiberCount - 1, distUnit);
                                        const feedStrandStart = getFiberPositionInRibbon(currentFeedFiber, feedUnit);
                                        const feedStrandEnd = getFiberPositionInRibbon(currentFeedFiber + segmentFiberCount - 1, feedUnit);
                                        const feedRibbonColor = getColorForRibbon(currentFeedRibbon);
                                        const distRibbonColor = getColorForRibbon(currentDistRibbon);
                                        rowNumber++;
                                        allRows.push(
                                          <TableRow key={`${circuit.id}-segment-${currentDistFiber}`} className={rowBgColor}>
                                            <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                            <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{displayName(feedCable)}-{feedCable.fiberCount}</TableCell>
                                            <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">
                                              <span className="flex items-center justify-start w-full">
                                                {ribbonBadge(feedRibbonColor, `R${currentFeedRibbon}`, tubeColorOf(feedMicro, currentFeedFiber))}<span>:</span>
                                                <StrandBadge n={feedStrandStart} micro={feedMicro} />
                                                {feedStrandStart !== feedStrandEnd && <>
                                                  <span>-</span>
                                                  <StrandBadge n={feedStrandEnd} micro={feedMicro} />
                                                </>}
                                              </span>
                                            </TableCell>
                                            <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">{circuitPrefix},{circuitStart}-{circuitEnd}</TableCell>
                                            <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">
                                              <span className="flex items-center justify-start w-full">
                                                {ribbonBadge(distRibbonColor, `R${currentDistRibbon}`, tubeColorOf(distMicro, currentDistFiber))}<span>:</span>
                                                <StrandBadge n={distStrandStart} micro={distMicro} />
                                                {distStrandStart !== distStrandEnd && <>
                                                  <span>-</span>
                                                  <StrandBadge n={distStrandEnd} micro={distMicro} />
                                                </>}
                                              </span>
                                            </TableCell>
                                            <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{distributionCable?.name}-{distributionCable?.fiberCount}</TableCell>
                                          </TableRow>
                                        );
                                        currentDistFiber += segmentFiberCount;
                                        currentFeedFiber += segmentFiberCount;
                                      }
                                    } else {
                                      if (!circuit.fiberStart || !circuit.fiberEnd) {
                                        rowNumber++;
                                        allRows.push(
                                          <TableRow key={circuit.id} className={rowBgColor}>
                                            <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                            <TableCell colSpan={6} className="text-center text-muted-foreground">
                                              Circuit {circuit.circuitId} - Invalid fiber positions.
                                            </TableCell>
                                          </TableRow>
                                        );
                                        return;
                                      }
                                      for (let i = 0; i < circuit.fiberEnd - circuit.fiberStart + 1; i++) {
                                        const distFiber = circuit.fiberStart + i;
                                        const feedFiber = (circuit.feedFiberStart || circuit.fiberStart) + i;
                                        const distRibbon = getRibbonNumber(distFiber);
                                        const distStrand = getFiberPositionInRibbon(distFiber, distUnit);
                                        const feedRibbon = getRibbonNumber(feedFiber);
                                        const feedStrand = getFiberPositionInRibbon(feedFiber, feedUnit);
                                        const circuitNumber = rangeStart + i;
                                        const feedColor = getColorForStrand(feedStrand, feedMicro);
                                        const distColor = getColorForStrand(distStrand, distMicro);
                                        const feedRibbonColor = getColorForRibbon(feedRibbon);
                                        const distRibbonColor = getColorForRibbon(distRibbon);
                                        rowNumber++;
                                        allRows.push(
                                          <TableRow key={`${circuit.id}-fiber-${i}`} className={rowBgColor}>
                                            <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                            <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{displayName(feedCable)}-{feedCable.fiberCount}</TableCell>
                                            <TableCell className="text-center py-0 px-0.5 whitespace-nowrap">{ribbonBadge(feedRibbonColor, `R${feedRibbon}`, tubeColorOf(feedMicro, feedFiber))}</TableCell>
                                            <TableCell className="text-center py-0 px-0.5">
                                              <StrandBadge n={feedStrand} micro={feedMicro} />
                                            </TableCell>
                                            <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">{circuitPrefix},{circuitNumber}</TableCell>
                                            <TableCell className="text-center py-0 px-0.5">
                                              <StrandBadge n={distStrand} micro={distMicro} />
                                            </TableCell>
                                            <TableCell className="text-center py-0 px-0.5 whitespace-nowrap">{ribbonBadge(distRibbonColor, `R${distRibbon}`, tubeColorOf(distMicro, distFiber))}</TableCell>
                                            <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{distributionCable?.name}-{distributionCable?.fiberCount}</TableCell>
                                          </TableRow>
                                        );
                                      }
                                    }
                                });
                                return allRows;
                              })()}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </div>
                    <div className="flex justify-center py-2">
                      <Button variant="destructive" size="sm" onClick={() => setSpliceMappingCableId(null)} className="px-6">
                        Return
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>
              );
            });
          })()}

          {distributionCables.map((distCable) => {
            const parentCable = distCable.parentCableId
              ? cables.find(c => c.id === distCable.parentCableId)
              : null;
            const distSortKey = `dist-${distCable.id}`;
            const distSort = getSpliceSort(distSortKey, "dist");
            const cableSplicedCircuits = splicedCircuits
              .filter(c => c.cableId === distCable.id)
              .sort(spliceComparator(distSort));
            
            // Calculate total rows by matching the rendering logic exactly
            let totalSpliceRows = 0;
            cableSplicedCircuits.forEach((circuit) => {
              const feedCableUnits = circuit.feedCableId ? cables.find((c) => c.id === circuit.feedCableId) : undefined;
              const distCableUnits = cables.find((c) => c.id === circuit.cableId);
              const feedMicro = feedCableUnits?.microFiber === 1;
              const distMicro = distCableUnits?.microFiber === 1;
              const feedUnit = feedMicro ? MICRO_TUBE_SIZE : 12;
              const distUnit = distMicro ? MICRO_TUBE_SIZE : 12;
              const distFiberStart = circuit.fiberStart;
              const distFiberEnd = circuit.fiberEnd;
              const feedFiberStart = circuit.feedFiberStart || circuit.fiberStart;
              const feedFiberEnd = circuit.feedFiberEnd || circuit.fiberEnd;

              if (!distFiberStart || !distFiberEnd || !feedFiberStart || !feedFiberEnd) {
                totalSpliceRows++;
                return;
              }

              if (useRibbonView) {
                let currentDistFiber = distFiberStart;
                let currentFeedFiber = feedFiberStart;

                while (currentDistFiber <= distFiberEnd) {
                  const currentDistRibbon = Math.ceil(currentDistFiber / 12);
                  const currentFeedRibbon = Math.ceil(currentFeedFiber / 12);

                  const distRibbonEnd = currentDistRibbon * 12;
                  const distSegmentEnd = Math.min(distRibbonEnd, distFiberEnd);
                  const feedRibbonEnd = currentFeedRibbon * 12;
                  const feedSegmentEnd = Math.min(feedRibbonEnd, feedFiberEnd);

                  const distFiberCount = distSegmentEnd - currentDistFiber + 1;
                  const feedFiberCount = feedSegmentEnd - currentFeedFiber + 1;
                  const segmentFiberCount = Math.min(distFiberCount, feedFiberCount);

                  totalSpliceRows++;

                  currentDistFiber += segmentFiberCount;
                  currentFeedFiber += segmentFiberCount;
                }
              } else {
                totalSpliceRows += (feedFiberEnd - feedFiberStart + 1);
              }
            });
            
            return (
              <Dialog
                  key={distCable.id}
                  open={spliceMappingCableId === distCable.id && spliceMappingType === "dist"}
                  onOpenChange={(open) => { if (!open) setSpliceMappingCableId(null); }}
                >
                  <DialogContent fullscreen aria-describedby={undefined} className="px-1 pt-8 pb-12 gap-0 overflow-y-auto [&>button]:hidden flex flex-col">
                    <DialogTitle className="text-center text-sm font-semibold pl-16">{distCable.name}-{distCable.fiberCount} {parentCable && ( <span className="ml-2 text-sm font-normal text-muted-foreground">(sub-splice from {displayName(parentCable)})</span> )}</DialogTitle>
                    <div className="overflow-x-auto flex-1">
                    {circuitsLoading ? (
                      <div className="text-center py-12 text-muted-foreground">Loading circuits...</div>
                    ) : cableSplicedCircuits.length === 0 ? (
                      <div className="text-center py-12 text-muted-foreground" data-testid={`text-no-spliced-circuits-${distCable.id}`}>
                        No circuits marked as spliced yet for {distCable.name}. Select this cable in the Cables tab and mark circuits as spliced.
                      </div>
                    ) : (
                      <div className="w-full max-w-full overflow-x-auto rounded-md border">
                        <Table className="text-xs w-full">
                          <TableHeader>
                            <TableRow className="bg-muted/50">
                              <TableHead rowSpan={3} className="text-center font-semibold py-0 px-0.5 whitespace-nowrap align-middle w-16">#</TableHead>
                              <TableHead colSpan={useRibbonView ? 2 : 3} rowSpan={2} className="text-center font-semibold bg-green-100 dark:bg-green-950/50 py-0 px-0.5 align-middle">{parentCable ? `Source (${displayName(parentCable)})` : "Feed"}</TableHead>
                              <TableHead className="text-center py-0 px-0.5">
                                <div className="flex items-center justify-center gap-1">
                                  <Label htmlFor={`view-toggle-${distCable.id}`} className="text-xs text-muted-foreground">Strands</Label>
                                  <Switch
                                    id={`view-toggle-${distCable.id}`}
                                    checked={useRibbonView}
                                    onCheckedChange={setUseRibbonView}
                                    data-testid={`switch-view-mode-${distCable.id}`}
                                    className="scale-75"
                                  />
                                  <Label htmlFor={`view-toggle-${distCable.id}`} className="text-xs text-muted-foreground">Ribbons</Label>
                                </div>
                              </TableHead>
                              <TableHead colSpan={useRibbonView ? 2 : 3} rowSpan={2} className="text-center font-semibold bg-blue-100 dark:bg-blue-950/50 py-0 px-0.5 align-middle">Distribution</TableHead>
                            </TableRow>
                            <TableRow className="bg-muted/50">
                              <TableHead className="text-center font-semibold py-0 px-0.5 whitespace-nowrap">Splices : {totalSpliceRows}</TableHead>
                            </TableRow>
                            <TableRow>
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Cable</TableHead>
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                <SpliceSortHeader
                                  label="Ribbon"
                                  mode="feed"
                                  value={distSort}
                                  onChange={(mode) => setSpliceSort(distSortKey, mode)}
                                  idPrefix={distSortKey}
                                />
                              </TableHead>
                              {!useRibbonView && <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Strand</TableHead>}
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                <SpliceSortHeader
                                  label="Circuit"
                                  mode="circuit"
                                  value={distSort}
                                  onChange={(mode) => setSpliceSort(distSortKey, mode)}
                                  idPrefix={distSortKey}
                                />
                              </TableHead>
                              {!useRibbonView && <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Strand</TableHead>}
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                <SpliceSortHeader
                                  label="Ribbon"
                                  mode="dist"
                                  value={distSort}
                                  onChange={(mode) => setSpliceSort(distSortKey, mode)}
                                  idPrefix={distSortKey}
                                />
                              </TableHead>
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Cable</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {(() => {
                              let rowNumber = 0;
                              let prevCableKey = "";
                              let cableGroupIdx = -1;
                              return cableSplicedCircuits.flatMap((circuit) => {
                                const feedCableUnits = circuit.feedCableId ? cables.find((c) => c.id === circuit.feedCableId) : undefined;
                                const distCableUnits = cables.find((c) => c.id === circuit.cableId);
                                const feedMicro = feedCableUnits?.microFiber === 1;
                                const distMicro = distCableUnits?.microFiber === 1;
                                const feedUnit = feedMicro ? MICRO_TUBE_SIZE : 12;
                                const distUnit = distMicro ? MICRO_TUBE_SIZE : 12;
                                const distributionCable = cables.find((c) => c.id === circuit.cableId);
                                const feedCable = circuit.feedCableId ? cables.find((c) => c.id === circuit.feedCableId) : undefined;

                                // Alternate background color on feed or distribution cable change
                                const cableKey = `${circuit.feedCableId ?? ''}:${circuit.cableId}`;
                                if (cableKey !== prevCableKey) {
                                  cableGroupIdx++;
                                  prevCableKey = cableKey;
                                }
                                const rowBgColor = cableGroupIdx % 2 === 0
                                  ? "bg-white dark:bg-background"
                                  : "bg-gray-200 dark:bg-muted/50";

                                if (!feedCable) {
                                  rowNumber++;
                                  return [(
                                    <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-spliced-circuit-${circuit.id}`}>
                                      <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                      <TableCell colSpan={useRibbonView ? 4 : 6} className="text-center text-muted-foreground">
                                        Circuit {circuit.circuitId} in {distributionCable?.name} - No feed cable selected. Please re-check the circuit.
                                      </TableCell>
                                    </TableRow>
                                  )];
                                }
                              
                              // Fiber optic color codes (12 colors, repeating pattern)
                              const fiberColors = [
                                { name: "blue", bg: "bg-blue-500", text: "text-white", colorClass: "text-blue-500" },
                                { name: "orange", bg: "bg-orange-500", text: "text-white", colorClass: "text-orange-500" },
                                { name: "green", bg: "bg-green-600", text: "text-white", colorClass: "text-green-600" },
                                { name: "brown", bg: "bg-amber-700", text: "text-white", colorClass: "text-amber-700" },
                                { name: "slate", bg: "bg-slate-500", text: "text-white", colorClass: "text-slate-500" },
                                { name: "white", bg: "bg-white", text: "text-black", colorClass: "text-black", ribbonBg: "bg-white", ribbonText: "text-black", ribbonBorder: "border-black" },
                                { name: "red", bg: "bg-red-600", text: "text-white", colorClass: "text-red-600" },
                                { name: "black", bg: "bg-black", text: "text-white", colorClass: "text-gray-400", ribbonBg: "bg-black", ribbonText: "text-gray-400", ribbonBorder: "border-black" },
                                { name: "yellow", bg: "bg-yellow-400", text: "text-black", colorClass: "text-yellow-500" },
                                { name: "violet", bg: "bg-purple-600", text: "text-white", colorClass: "text-purple-600" },
                                { name: "pink", bg: "bg-pink-500", text: "text-white", colorClass: "text-pink-500" },
                                { name: "aqua", bg: "bg-cyan-400", text: "text-black", colorClass: "text-cyan-500" },
                              ];
                              
                              // Micro-fiber is a property of the CABLE, not a view mode: a micro cable counts
                              // 36 to a tube, a standard cable 12 to a ribbon, so each side of a splice row
                              // is measured and coloured by its own cable.
                              const getRibbonNumber = (fiber: number, unit: number = 12) => Math.ceil(fiber / unit);
                              const getFiberPositionInRibbon = (fiber: number, unit: number = 12) => ((fiber - 1) % unit) + 1;
                              const getColorForStrand = (strand: number, micro = false) => micro ? getMicroStrandColor(strand) : fiberColors[(strand - 1) % 12];
                              const getColorForRibbon = (ribbon: number) => fiberColors[(ribbon - 1) % 12];
                              // Outline-style ribbon chip: tinted border + text, with solid fills only
                              // for white and black, which would otherwise be unreadable.
                              const ribbonBadge = (color: { colorClass: string; ribbonBg?: string; ribbonText?: string; ribbonBorder?: string }, label: string, tube?: { hex: string }) => {
                                  // A tube colour, when present, is drawn as the chip outline.
                                  const outline = tube ? { borderColor: tube.hex, borderWidth: "2px" } : undefined;
                                  if (color.ribbonBg) {
                                    return <span className={`inline-block px-0.5 rounded border ${tube ? "" : color.ribbonBorder} ${color.ribbonBg} ${color.ribbonText} font-mono font-semibold text-xs`} style={outline}>{label}</span>;
                                  }
                                  return <span className={`inline-block px-0.5 rounded border font-mono font-semibold text-xs ${color.colorClass}`} style={outline ?? { borderColor: "currentColor" }}>{label}</span>;
                                };
                                // On a micro cable the ribbon chip is outlined in its tube's colour, so the
                                // tube reads off the same badge instead of needing its own chip.
                                const tubeColorOf = (micro: boolean, fiber: number) =>
                                    micro ? getMicroTubeColor(getMicroTubeNumber(fiber)) : undefined;
                              const StrandBadge = ({ n, micro }: { n: number; micro: boolean }) => {
                                const c = getColorForStrand(n, micro);
                                return (
                                  <span className={`inline-flex items-center px-0.5 rounded border border-black ${c.bg} ${c.text} font-mono font-semibold text-xs`}>
                                    {n}{micro && <RingMarks count={getMicroRingCount(n)} />}
                                  </span>
                                );
                              };
                              
                              // Parse circuit ID to get the circuit numbers
                              const circuitIdParts = circuit.circuitId.split(',');
                              const circuitPrefix = circuitIdParts[0] || "";
                              const circuitRange = circuitIdParts[1] || "";
                              const rangeParts = circuitRange.split('-');
                              
                              // Safety check for valid circuit ID format
                                if (rangeParts.length !== 2 || !rangeParts[0] || !rangeParts[1]) {
                                  rowNumber++;
                                  return [(
                                    <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-spliced-circuit-${circuit.id}`}>
                                      <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                      <TableCell colSpan={useRibbonView ? 4 : 6} className="text-center text-muted-foreground">
                                        Circuit {circuit.circuitId} in {distributionCable?.name} - Invalid circuit ID format.
                                      </TableCell>
                                    </TableRow>
                                  )];
                                }

                                const rangeStart = parseInt(rangeParts[0].trim());
                                const rangeEnd = parseInt(rangeParts[1].trim());

                                // Safety check for valid numbers
                                if (isNaN(rangeStart) || isNaN(rangeEnd)) {
                                  rowNumber++;
                                  return [(
                                    <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-spliced-circuit-${circuit.id}`}>
                                      <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                      <TableCell colSpan={useRibbonView ? 4 : 6} className="text-center text-muted-foreground">
                                        Circuit {circuit.circuitId} in {distributionCable?.name} - Invalid circuit number range.
                                      </TableCell>
                                    </TableRow>
                                  )];
                                }
                                
                                if (useRibbonView) {
                                  // Full ribbon view
                                  const ribbonRows = [];
                                  
                                  const distFiberStart = circuit.fiberStart;
                                  const distFiberEnd = circuit.fiberEnd;
                                  const feedFiberStart = circuit.feedFiberStart || circuit.fiberStart;
                                  const feedFiberEnd = circuit.feedFiberEnd || circuit.fiberEnd;
                                  
                                  if (!distFiberStart || !distFiberEnd || !feedFiberStart || !feedFiberEnd ||
                                      isNaN(distFiberStart) || isNaN(distFiberEnd) || isNaN(feedFiberStart) || isNaN(feedFiberEnd)) {
                                    rowNumber++;
                                    return [(
                                      <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-spliced-circuit-${circuit.id}`}>
                                        <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                        <TableCell colSpan={4} className="text-center text-muted-foreground">
                                          Circuit {circuit.circuitId} in {distributionCable?.name} - Invalid fiber positions.
                                        </TableCell>
                                      </TableRow>
                                    )];
                                  }
                                  
                                  let currentDistFiber = distFiberStart;
                                  let currentFeedFiber = feedFiberStart;
                                  
                                  while (currentDistFiber <= distFiberEnd) {
                                    const currentDistRibbon = getRibbonNumber(currentDistFiber);
                                    const currentFeedRibbon = getRibbonNumber(currentFeedFiber);
                                    
                                    const distRibbonEnd = currentDistRibbon * 12;
                                    const distSegmentEnd = Math.min(distRibbonEnd, distFiberEnd);
                                    const feedRibbonEnd = currentFeedRibbon * 12;
                                    const feedSegmentEnd = Math.min(feedRibbonEnd, feedFiberEnd);
                                    
                                    const distFiberCount = distSegmentEnd - currentDistFiber + 1;
                                    const feedFiberCount = feedSegmentEnd - currentFeedFiber + 1;
                                    const segmentFiberCount = Math.min(distFiberCount, feedFiberCount);
                                    
                                    const fiberOffset = currentDistFiber - distFiberStart;
                                    const circuitStart = rangeStart + fiberOffset;
                                    const circuitEnd = circuitStart + segmentFiberCount - 1;
                                    
                                    const distStrandStart = getFiberPositionInRibbon(currentDistFiber, distUnit);
                                    const distStrandEnd = getFiberPositionInRibbon(currentDistFiber + segmentFiberCount - 1, distUnit);
                                    const feedStrandStart = getFiberPositionInRibbon(currentFeedFiber, feedUnit);
                                    const feedStrandEnd = getFiberPositionInRibbon(currentFeedFiber + segmentFiberCount - 1, feedUnit);
                                    
                                    const feedRibbonColor = getColorForRibbon(currentFeedRibbon);
                                    const distRibbonColor = getColorForRibbon(currentDistRibbon);
                                    
                                    rowNumber++;
                                    ribbonRows.push(
                                      <TableRow key={`${circuit.id}-segment-${currentDistFiber}`} className={rowBgColor} data-testid={`row-ribbon-${circuit.id}-${currentDistFiber}`}>
                                        <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                        <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{displayName(feedCable)}-{feedCable.fiberCount}</TableCell>
                                        <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">
                                          <span className="flex items-center justify-start w-full">
                                            {ribbonBadge(feedRibbonColor, `R${currentFeedRibbon}`, tubeColorOf(feedMicro, currentFeedFiber))}<span>:</span>
                                            <StrandBadge n={feedStrandStart} micro={feedMicro} />
                                            {feedStrandStart !== feedStrandEnd && <>
                                              <span>-</span>
                                              <StrandBadge n={feedStrandEnd} micro={feedMicro} />
                                            </>}
                                          </span>
                                        </TableCell>
                                        <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">{circuitPrefix},{circuitStart}-{circuitEnd}</TableCell>
                                        <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">
                                          <span className="flex items-center justify-start w-full">
                                            {ribbonBadge(distRibbonColor, `R${currentDistRibbon}`, tubeColorOf(distMicro, currentDistFiber))}<span>:</span>
                                            <StrandBadge n={distStrandStart} micro={distMicro} />
                                            {distStrandStart !== distStrandEnd && <>
                                              <span>-</span>
                                              <StrandBadge n={distStrandEnd} micro={distMicro} />
                                            </>}
                                          </span>
                                        </TableCell>
                                        <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{distributionCable?.name}-{distributionCable?.fiberCount}</TableCell>
                                      </TableRow>
                                    );

                                    currentDistFiber += segmentFiberCount;
                                    currentFeedFiber += segmentFiberCount;
                                  }

                                  return ribbonRows;
                                } else {
                                  // Fiber view
                                  const fiberRows = [];

                                  if (!circuit.fiberStart || !circuit.fiberEnd || isNaN(circuit.fiberStart) || isNaN(circuit.fiberEnd)) {
                                    rowNumber++;
                                    return [(
                                      <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-spliced-circuit-${circuit.id}`}>
                                        <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                        <TableCell colSpan={6} className="text-center text-muted-foreground">
                                          Circuit {circuit.circuitId} in {distributionCable?.name} - Invalid fiber positions.
                                        </TableCell>
                                      </TableRow>
                                    )];
                                  }
                                  
                                  for (let i = 0; i < circuit.fiberEnd - circuit.fiberStart + 1; i++) {
                                    const distFiber = circuit.fiberStart + i;
                                    const feedFiber = (circuit.feedFiberStart || circuit.fiberStart) + i;
                                    
                                    const distRibbon = getRibbonNumber(distFiber);
                                    const distStrand = getFiberPositionInRibbon(distFiber, distUnit);
                                    const feedRibbon = getRibbonNumber(feedFiber);
                                    const feedStrand = getFiberPositionInRibbon(feedFiber, feedUnit);
                                    
                                    const circuitNumber = rangeStart + i;
                                    const feedColor = getColorForStrand(feedStrand, feedMicro);
                                    const distColor = getColorForStrand(distStrand, distMicro);
                                    const feedRibbonColor = getColorForRibbon(feedRibbon);
                                    const distRibbonColor = getColorForRibbon(distRibbon);
                                    
                                    rowNumber++;
                                    fiberRows.push(
                                      <TableRow key={`${circuit.id}-fiber-${i}`} className={rowBgColor} data-testid={`row-fiber-${circuit.id}-${i}`}>
                                        <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                        <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{displayName(feedCable)}-{feedCable.fiberCount}</TableCell>
                                        <TableCell className="text-center py-0 px-0.5 whitespace-nowrap">{ribbonBadge(feedRibbonColor, `R${feedRibbon}`, tubeColorOf(feedMicro, feedFiber))}</TableCell>
                                        <TableCell className="text-center py-0 px-0.5">
                                          <StrandBadge n={feedStrand} micro={feedMicro} />
                                        </TableCell>
                                        <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">{circuitPrefix},{circuitNumber}</TableCell>
                                        <TableCell className="text-center py-0 px-0.5">
                                          <StrandBadge n={distStrand} micro={distMicro} />
                                        </TableCell>
                                        <TableCell className="text-center py-0 px-0.5 whitespace-nowrap">{ribbonBadge(distRibbonColor, `R${distRibbon}`, tubeColorOf(distMicro, distFiber))}</TableCell>
                                        <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{distributionCable?.name}-{distributionCable?.fiberCount}</TableCell>
                                      </TableRow>
                                    );
                                  }

                                  return fiberRows;
                                }
                              });
                            })()}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-center py-2">
                    <Button variant="destructive" size="sm" onClick={() => setSpliceMappingCableId(null)} className="px-6">
                      Return
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            );
          })}

          {/* Feed Cable Splice Tabs */}
          {feedCables.map((feedCable) => {
            // Get all Distribution circuits that are spliced to this Feed cable
            const feedSortKey = `feed-${feedCable.id}`;
            const feedSort = getSpliceSort(feedSortKey, "feed");
            const feedSplicedCircuits = allCircuits.filter(c =>
              c.isSpliced === 1 && c.feedCableId === feedCable.id
            ).sort(spliceComparator(feedSort));
            
            // Calculate total rows by matching the rendering logic exactly
            let totalSpliceRows = 0;
            feedSplicedCircuits.forEach((circuit) => {
              const feedCableUnits = circuit.feedCableId ? cables.find((c) => c.id === circuit.feedCableId) : undefined;
              const distCableUnits = cables.find((c) => c.id === circuit.cableId);
              const feedMicro = feedCableUnits?.microFiber === 1;
              const distMicro = distCableUnits?.microFiber === 1;
              const feedUnit = feedMicro ? MICRO_TUBE_SIZE : 12;
              const distUnit = distMicro ? MICRO_TUBE_SIZE : 12;
              const distFiberStart = circuit.fiberStart;
              const distFiberEnd = circuit.fiberEnd;
              const feedFiberStart = circuit.feedFiberStart || circuit.fiberStart;
              const feedFiberEnd = circuit.feedFiberEnd || circuit.fiberEnd;

              if (!distFiberStart || !distFiberEnd || !feedFiberStart || !feedFiberEnd) {
                totalSpliceRows++;
                return;
              }

              if (useRibbonView) {
                let currentDistFiber = distFiberStart;
                let currentFeedFiber = feedFiberStart;

                while (currentDistFiber <= distFiberEnd) {
                  const currentDistRibbon = Math.ceil(currentDistFiber / 12);
                  const currentFeedRibbon = Math.ceil(currentFeedFiber / 12);

                  const distRibbonEnd = currentDistRibbon * 12;
                  const distSegmentEnd = Math.min(distRibbonEnd, distFiberEnd);
                  const feedRibbonEnd = currentFeedRibbon * 12;
                  const feedSegmentEnd = Math.min(feedRibbonEnd, feedFiberEnd);

                  const distFiberCount = distSegmentEnd - currentDistFiber + 1;
                  const feedFiberCount = feedSegmentEnd - currentFeedFiber + 1;
                  const segmentFiberCount = Math.min(distFiberCount, feedFiberCount);

                  totalSpliceRows++;

                  currentDistFiber += segmentFiberCount;
                  currentFeedFiber += segmentFiberCount;
                }
              } else {
                totalSpliceRows += (feedFiberEnd - feedFiberStart + 1);
              }
            });
            
            return (
              <Dialog
                  key={`feed-${feedCable.id}`}
                  open={spliceMappingCableId === feedCable.id && spliceMappingType === "feed"}
                  onOpenChange={(open) => { if (!open) setSpliceMappingCableId(null); }}
                >
                  <DialogContent fullscreen aria-describedby={undefined} className="px-1 pt-8 pb-12 gap-0 overflow-y-auto [&>button]:hidden flex flex-col">
                    <DialogTitle className="text-center text-sm font-semibold pl-16">{displayName(feedCable)}-{feedCable.fiberCount}</DialogTitle>
                    <div className="overflow-x-auto flex-1">
                    {circuitsLoading ? (
                      <div className="text-center py-12 text-muted-foreground">Loading circuits...</div>
                    ) : feedSplicedCircuits.length === 0 ? (
                      <div className="text-center py-12 text-muted-foreground" data-testid={`text-no-feed-spliced-circuits-${feedCable.id}`}>
                        No Distribution circuits spliced to {displayName(feedCable)} yet. Check circuits in Distribution cables.
                      </div>
                    ) : (
                      <div className="w-full max-w-full overflow-x-auto rounded-md border">
                        <Table className="text-xs w-full">
                          <TableHeader>
                            <TableRow className="bg-muted/50">
                              <TableHead rowSpan={3} className="text-center font-semibold py-0 px-0.5 whitespace-nowrap align-middle w-16">#</TableHead>
                              <TableHead colSpan={useRibbonView ? 2 : 3} rowSpan={2} className="text-center font-semibold bg-green-100 dark:bg-green-950/50 py-0 px-0.5 align-middle">Feed</TableHead>
                              <TableHead className="text-center py-0 px-0.5">
                                <div className="flex items-center justify-center gap-1">
                                  <Label htmlFor={`view-toggle-feed-${feedCable.id}`} className="text-xs text-muted-foreground">Strands</Label>
                                  <Switch
                                    id={`view-toggle-feed-${feedCable.id}`}
                                    checked={useRibbonView}
                                    onCheckedChange={setUseRibbonView}
                                    data-testid={`switch-view-mode-feed-${feedCable.id}`}
                                    className="scale-75"
                                  />
                                  <Label htmlFor={`view-toggle-feed-${feedCable.id}`} className="text-xs text-muted-foreground">Ribbons</Label>
                                </div>
                              </TableHead>
                              <TableHead colSpan={useRibbonView ? 2 : 3} rowSpan={2} className="text-center font-semibold bg-blue-100 dark:bg-blue-950/50 py-0 px-0.5 align-middle">Distribution</TableHead>
                            </TableRow>
                            <TableRow className="bg-muted/50">
                              <TableHead className="text-center font-semibold py-0 px-0.5 whitespace-nowrap">Splices : {totalSpliceRows}</TableHead>
                            </TableRow>
                            <TableRow>
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Cable</TableHead>
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                <SpliceSortHeader
                                  label="Ribbon"
                                  mode="feed"
                                  value={feedSort}
                                  onChange={(mode) => setSpliceSort(feedSortKey, mode)}
                                  idPrefix={feedSortKey}
                                />
                              </TableHead>
                              {!useRibbonView && <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Strand</TableHead>}
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                <SpliceSortHeader
                                  label="Circuit"
                                  mode="circuit"
                                  value={feedSort}
                                  onChange={(mode) => setSpliceSort(feedSortKey, mode)}
                                  idPrefix={feedSortKey}
                                />
                              </TableHead>
                              {!useRibbonView && <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Strand</TableHead>}
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">
                                <SpliceSortHeader
                                  label="Ribbon"
                                  mode="dist"
                                  value={feedSort}
                                  onChange={(mode) => setSpliceSort(feedSortKey, mode)}
                                  idPrefix={feedSortKey}
                                />
                              </TableHead>
                              <TableHead className="text-center py-0 px-0.5 whitespace-nowrap">Cable</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {(() => {
                              let rowNumber = 0;
                              let prevFeedCableKey = "";
                              let feedCableGroupIdx = -1;
                              return feedSplicedCircuits.flatMap((circuit) => {
                                const feedCableUnits = circuit.feedCableId ? cables.find((c) => c.id === circuit.feedCableId) : undefined;
                                const distCableUnits = cables.find((c) => c.id === circuit.cableId);
                                const feedMicro = feedCableUnits?.microFiber === 1;
                                const distMicro = distCableUnits?.microFiber === 1;
                                const feedUnit = feedMicro ? MICRO_TUBE_SIZE : 12;
                                const distUnit = distMicro ? MICRO_TUBE_SIZE : 12;
                                const distributionCable = cables.find((c) => c.id === circuit.cableId);

                                // Alternate background color on cable change
                                const feedCableKey = `${circuit.feedCableId ?? ''}:${circuit.cableId}`;
                                if (feedCableKey !== prevFeedCableKey) {
                                  feedCableGroupIdx++;
                                  prevFeedCableKey = feedCableKey;
                                }
                                const rowBgColor = feedCableGroupIdx % 2 === 0
                                  ? "bg-white dark:bg-background"
                                  : "bg-gray-200 dark:bg-muted/50";

                                // Fiber optic color codes (12 colors, repeating pattern)
                                const fiberColors = [
                                  { name: "blue", bg: "bg-blue-500", text: "text-white", colorClass: "text-blue-500" },
                                  { name: "orange", bg: "bg-orange-500", text: "text-white", colorClass: "text-orange-500" },
                                  { name: "green", bg: "bg-green-600", text: "text-white", colorClass: "text-green-600" },
                                  { name: "brown", bg: "bg-amber-700", text: "text-white", colorClass: "text-amber-700" },
                                  { name: "slate", bg: "bg-slate-500", text: "text-white", colorClass: "text-slate-500" },
                                  { name: "white", bg: "bg-white", text: "text-black", colorClass: "text-black", ribbonBg: "bg-white", ribbonText: "text-black", ribbonBorder: "border-black" },
                                  { name: "red", bg: "bg-red-600", text: "text-white", colorClass: "text-red-600" },
                                  { name: "black", bg: "bg-black", text: "text-white", colorClass: "text-gray-400", ribbonBg: "bg-black", ribbonText: "text-gray-400", ribbonBorder: "border-black" },
                                  { name: "yellow", bg: "bg-yellow-400", text: "text-black", colorClass: "text-yellow-500" },
                                  { name: "violet", bg: "bg-purple-600", text: "text-white", colorClass: "text-purple-600" },
                                  { name: "pink", bg: "bg-pink-500", text: "text-white", colorClass: "text-pink-500" },
                                  { name: "aqua", bg: "bg-cyan-400", text: "text-black", colorClass: "text-cyan-500" },
                                ];
                                
                                // Micro-fiber is a property of the CABLE, not a view mode: a micro cable counts
                                // 36 to a tube, a standard cable 12 to a ribbon, so each side of a splice row
                                // is measured and coloured by its own cable.
                                const getRibbonNumber = (fiber: number, unit: number = 12) => Math.ceil(fiber / unit);
                                const getFiberPositionInRibbon = (fiber: number, unit: number = 12) => ((fiber - 1) % unit) + 1;
                                const getColorForStrand = (strand: number, micro = false) => micro ? getMicroStrandColor(strand) : fiberColors[(strand - 1) % 12];
                                const getColorForRibbon = (ribbon: number) => fiberColors[(ribbon - 1) % 12];
                                // Outline-style ribbon chip: tinted border + text, with solid fills only
                                // for white and black, which would otherwise be unreadable.
                                const ribbonBadge = (color: { colorClass: string; ribbonBg?: string; ribbonText?: string; ribbonBorder?: string }, label: string, tube?: { hex: string }) => {
                                    // A tube colour, when present, is drawn as the chip outline.
                                    const outline = tube ? { borderColor: tube.hex, borderWidth: "2px" } : undefined;
                                    if (color.ribbonBg) {
                                      return <span className={`inline-block px-0.5 rounded border ${tube ? "" : color.ribbonBorder} ${color.ribbonBg} ${color.ribbonText} font-mono font-semibold text-xs`} style={outline}>{label}</span>;
                                    }
                                    return <span className={`inline-block px-0.5 rounded border font-mono font-semibold text-xs ${color.colorClass}`} style={outline ?? { borderColor: "currentColor" }}>{label}</span>;
                                  };
                                  // On a micro cable the ribbon chip is outlined in its tube's colour, so the
                                  // tube reads off the same badge instead of needing its own chip.
                                  const tubeColorOf = (micro: boolean, fiber: number) =>
                                      micro ? getMicroTubeColor(getMicroTubeNumber(fiber)) : undefined;
                                const StrandBadge = ({ n, micro }: { n: number; micro: boolean }) => {
                                  const c = getColorForStrand(n, micro);
                                  return (
                                    <span className={`inline-flex items-center px-0.5 rounded border border-black ${c.bg} ${c.text} font-mono font-semibold text-xs`}>
                                      {n}{micro && <RingMarks count={getMicroRingCount(n)} />}
                                    </span>
                                  );
                                };
                                
                                // Parse circuit ID to get the circuit numbers
                                const circuitIdParts = circuit.circuitId.split(',');
                                const circuitPrefix = circuitIdParts[0] || "";
                                const circuitRange = circuitIdParts[1] || "";
                                const rangeParts = circuitRange.split('-');
                                
                                // Safety check for valid circuit ID format
                                if (rangeParts.length !== 2 || !rangeParts[0] || !rangeParts[1]) {
                                  rowNumber++;
                                  return [(
                                    <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-feed-spliced-circuit-${circuit.id}`}>
                                      <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                      <TableCell colSpan={useRibbonView ? 4 : 6} className="text-center text-muted-foreground">
                                        Circuit {circuit.circuitId} in {distributionCable?.name} - Invalid circuit ID format.
                                      </TableCell>
                                    </TableRow>
                                  )];
                                }
                                
                                const rangeStart = parseInt(rangeParts[0].trim());
                                const rangeEnd = parseInt(rangeParts[1].trim());
                                
                                // Safety check for valid numbers
                                if (isNaN(rangeStart) || isNaN(rangeEnd)) {
                                  rowNumber++;
                                  return [(
                                    <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-feed-spliced-circuit-${circuit.id}`}>
                                      <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                      <TableCell colSpan={useRibbonView ? 4 : 6} className="text-center text-muted-foreground">
                                        Circuit {circuit.circuitId} in {distributionCable?.name} - Invalid circuit number range.
                                      </TableCell>
                                    </TableRow>
                                  )];
                                }
                                
                                if (useRibbonView) {
                                  // Full ribbon view
                                  const ribbonRows = [];
                                  
                                  const distFiberStart = circuit.fiberStart;
                                  const distFiberEnd = circuit.fiberEnd;
                                  const feedFiberStart = circuit.feedFiberStart || circuit.fiberStart;
                                  const feedFiberEnd = circuit.feedFiberEnd || circuit.fiberEnd;
                                  
                                  // Safety check for valid fiber positions
                                  if (!distFiberStart || !distFiberEnd || !feedFiberStart || !feedFiberEnd ||
                                      isNaN(distFiberStart) || isNaN(distFiberEnd) || isNaN(feedFiberStart) || isNaN(feedFiberEnd)) {
                                    rowNumber++;
                                    return [(
                                      <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-feed-spliced-circuit-${circuit.id}`}>
                                        <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                        <TableCell colSpan={4} className="text-center text-muted-foreground">
                                          Circuit {circuit.circuitId} in {distributionCable?.name} - Invalid fiber positions.
                                        </TableCell>
                                      </TableRow>
                                    )];
                                  }
                                  
                                  // Process each group of fibers that share the same ribbon pair
                                  let currentDistFiber = distFiberStart;
                                  let currentFeedFiber = feedFiberStart;
                                  
                                  while (currentDistFiber <= distFiberEnd) {
                                    const currentDistRibbon = getRibbonNumber(currentDistFiber);
                                    const currentFeedRibbon = getRibbonNumber(currentFeedFiber);
                                    
                                    const distRibbonEnd = currentDistRibbon * 12;
                                    const distSegmentEnd = Math.min(distRibbonEnd, distFiberEnd);
                                    
                                    const feedRibbonEnd = currentFeedRibbon * 12;
                                    const feedSegmentEnd = Math.min(feedRibbonEnd, feedFiberEnd);
                                    
                                    const distFiberCount = distSegmentEnd - currentDistFiber + 1;
                                    const feedFiberCount = feedSegmentEnd - currentFeedFiber + 1;
                                    const segmentFiberCount = Math.min(distFiberCount, feedFiberCount);
                                    
                                    const fiberOffset = currentDistFiber - distFiberStart;
                                    const circuitStart = rangeStart + fiberOffset;
                                    const circuitEnd = circuitStart + segmentFiberCount - 1;
                                    
                                    const distStrandStart = getFiberPositionInRibbon(currentDistFiber, distUnit);
                                    const distStrandEnd = getFiberPositionInRibbon(currentDistFiber + segmentFiberCount - 1, distUnit);
                                    const feedStrandStart = getFiberPositionInRibbon(currentFeedFiber, feedUnit);
                                    const feedStrandEnd = getFiberPositionInRibbon(currentFeedFiber + segmentFiberCount - 1, feedUnit);
                                    
                                    const feedRibbonColor = getColorForRibbon(currentFeedRibbon);
                                    const distRibbonColor = getColorForRibbon(currentDistRibbon);
                                    
                                    rowNumber++;
                                    ribbonRows.push(
                                      <TableRow key={`${circuit.id}-feed-segment-${currentDistFiber}`} className={rowBgColor} data-testid={`row-feed-ribbon-${circuit.id}-${currentDistFiber}`}>
                                        <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                        <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{displayName(feedCable)}-{feedCable.fiberCount}</TableCell>
                                        <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">
                                          <span className="flex items-center justify-start w-full">
                                            {ribbonBadge(feedRibbonColor, `R${currentFeedRibbon}`, tubeColorOf(feedMicro, currentFeedFiber))}<span>:</span>
                                            <StrandBadge n={feedStrandStart} micro={feedMicro} />
                                            {feedStrandStart !== feedStrandEnd && <>
                                              <span>-</span>
                                              <StrandBadge n={feedStrandEnd} micro={feedMicro} />
                                            </>}
                                          </span>
                                        </TableCell>
                                        <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">{circuitPrefix},{circuitStart}-{circuitEnd}</TableCell>
                                        <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">
                                          <span className="flex items-center justify-start w-full">
                                            {ribbonBadge(distRibbonColor, `R${currentDistRibbon}`, tubeColorOf(distMicro, currentDistFiber))}<span>:</span>
                                            <StrandBadge n={distStrandStart} micro={distMicro} />
                                            {distStrandStart !== distStrandEnd && <>
                                              <span>-</span>
                                              <StrandBadge n={distStrandEnd} micro={distMicro} />
                                            </>}
                                          </span>
                                        </TableCell>
                                        <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{distributionCable?.name}-{distributionCable?.fiberCount}</TableCell>
                                      </TableRow>
                                    );
                                    
                                    currentDistFiber += segmentFiberCount;
                                    currentFeedFiber += segmentFiberCount;
                                  }
                                  
                                  return ribbonRows;
                                } else {
                                  // Fiber view: show one row per fiber
                                  const fiberRows = [];

                                  if (!circuit.fiberStart || !circuit.fiberEnd || isNaN(circuit.fiberStart) || isNaN(circuit.fiberEnd)) {
                                    rowNumber++;
                                    return [(
                                      <TableRow key={circuit.id} className={rowBgColor} data-testid={`row-feed-spliced-circuit-${circuit.id}`}>
                                        <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                        <TableCell colSpan={6} className="text-center text-muted-foreground">
                                          Circuit {circuit.circuitId} in {distributionCable?.name} - Invalid fiber positions.
                                        </TableCell>
                                      </TableRow>
                                    )];
                                  }
                                  
                                  for (let i = 0; i < circuit.fiberEnd - circuit.fiberStart + 1; i++) {
                                    const distFiber = circuit.fiberStart + i;
                                    const feedFiber = (circuit.feedFiberStart || circuit.fiberStart) + i;
                                    
                                    const distRibbon = getRibbonNumber(distFiber);
                                    const distStrand = getFiberPositionInRibbon(distFiber, distUnit);
                                    const feedRibbon = getRibbonNumber(feedFiber);
                                    const feedStrand = getFiberPositionInRibbon(feedFiber, feedUnit);
                                    
                                    const circuitNumber = rangeStart + i;
                                    const feedColor = getColorForStrand(feedStrand, feedMicro);
                                    const distColor = getColorForStrand(distStrand, distMicro);
                                    const feedRibbonColor = getColorForRibbon(feedRibbon);
                                    const distRibbonColor = getColorForRibbon(distRibbon);
                                    
                                    rowNumber++;
                                    fiberRows.push(
                                      <TableRow key={`${circuit.id}-feed-fiber-${i}`} className={rowBgColor} data-testid={`row-feed-fiber-${circuit.id}-${i}`}>
                                        <TableCell className="text-center font-mono py-0 px-0.5">{rowNumber}</TableCell>
                                        <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{displayName(feedCable)}-{feedCable.fiberCount}</TableCell>
                                        <TableCell className="text-center py-0 px-0.5 whitespace-nowrap">{ribbonBadge(feedRibbonColor, `R${feedRibbon}`, tubeColorOf(feedMicro, feedFiber))}</TableCell>
                                        <TableCell className="text-center py-0 px-0.5">
                                          <StrandBadge n={feedStrand} micro={feedMicro} />
                                        </TableCell>
                                        <TableCell className="text-center font-mono font-semibold py-0 px-0.5 whitespace-nowrap">{circuitPrefix},{circuitNumber}</TableCell>
                                        <TableCell className="text-center py-0 px-0.5">
                                          <StrandBadge n={distStrand} micro={distMicro} />
                                        </TableCell>
                                        <TableCell className="text-center py-0 px-0.5 whitespace-nowrap">{ribbonBadge(distRibbonColor, `R${distRibbon}`, tubeColorOf(distMicro, distFiber))}</TableCell>
                                        <TableCell className="text-center font-mono py-0 px-0.5 whitespace-nowrap">{distributionCable?.name}-{distributionCable?.fiberCount}</TableCell>
                                      </TableRow>
                                    );
                                  }
                                  
                                  return fiberRows;
                                }
                              });
                            })()}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-center py-2">
                    <Button variant="destructive" size="sm" onClick={() => setSpliceMappingCableId(null)} className="px-6">
                      Return
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            );
          })}
        </Tabs>
      </main>

      <Dialog open={cableDialogOpen} onOpenChange={(open) => {
        // Don't close while camera is active (browser loses focus when camera app opens)
        if (!open && cameraActiveRef.current) return;
        setCableDialogOpen(open);
        if (!open) {
          setEditingCable(null);
        }
      }}>
        <DialogContent
          data-testid="dialog-cable-form"
          onPointerDownOutside={(e) => e.preventDefault()}
          onFocusOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => { if (cameraActiveRef.current) e.preventDefault(); }}
        >
          <DialogHeader>
            <DialogTitle>
              {editingCable ? "Edit Cable" : contextCableId ? "Add Cable to Sub-Splice" : "Add New Cable"}
            </DialogTitle>
            <DialogDescription>
              {editingCable
                ? "Update cable details and circuit information"
                : contextCableId
                  ? "Add a feed or distribution cable to this sub-splice"
                  : "Create a new cable with circuits for splicing"}
            </DialogDescription>
          </DialogHeader>
          <CableForm
            cable={editingCable || undefined}
            onSubmit={handleCableSubmit}
            onCancel={() => {
              setCableDialogOpen(false);
              setEditingCable(null);
            }}
            isLoading={createCableMutation.isPending || updateCableMutation.isPending}
            mode={mode}
            existingCables={cables}
            splicedFromCable={contextCableId ? (cables.find(c => c.id === contextCableId) ?? undefined) : undefined}
            onTakePicture={handleTakePicture}
            cameraOcrImage={cameraOcrImage}
            onCameraOcrImageUsed={() => setCameraOcrImage("")}
          />
        </DialogContent>
      </Dialog>

      {/* Camera file input — lives at page level so it survives dialog lifecycle */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleCameraFileChange}
        className="hidden"
      />

      <CropDialog
        open={cropDialogOpen}
        onOpenChange={setCropDialogOpen}
        imageSrc={cameraRawImage}
        onImageCropped={(croppedImage) => {
          setCameraOcrImage(croppedImage);
          setCropDialogOpen(false);
          setCameraRawImage("");
          // Ensure cable dialog is open so CableForm can receive the image
          setCableDialogOpen(true);
        }}
        onRetake={() => {
          setCropDialogOpen(false);
          setCameraRawImage("");
          setTimeout(() => cameraInputRef.current?.click(), 100);
        }}
      />

      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent data-testid="dialog-reset-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Reset All Data</AlertDialogTitle>
            <AlertDialogDescription>
              The project you are clearing stays in History under its own name, so you can open it again from there or with Undo.
              This will then clear all cables and circuits. Are you sure you want to continue?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-reset-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => resetMutation.mutate()}
              data-testid="button-reset-confirm"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Reset All Data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={tutorialDialogOpen} onOpenChange={setTutorialDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start Tutorial</AlertDialogTitle>
            <AlertDialogDescription>
              Running the tutorial will reset all current cables and circuits. Any unsaved data will be lost.
              Do you want to proceed?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                setTutorialDialogOpen(false);
                const abortController = new AbortController();
                tutorialAbortRef.current = abortController;
                setTutorialRunning(true);
                try {
                  await runTutorial({
                    setCursorPos,
                    showToast: (title, description) => toast({ title, description }),
                    mode,
                    signal: abortController.signal,
                  });
                } catch (err: any) {
                  if (err?.name === "AbortError" || abortController.signal.aborted) {
                    setCursorPos({ x: 0, y: 0, visible: false, clicking: false });
                    toast({ title: "Tutorial stopped" });
                  } else {
                    console.error("Tutorial error:", err);
                    toast({ title: "Tutorial error", variant: "destructive" });
                  }
                } finally {
                  setTutorialRunning(false);
                  tutorialAbortRef.current = null;
                }
              }}
            >
              Start Tutorial
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent data-testid="dialog-save-filename">
          <DialogHeader>
            <DialogTitle>Export Project</DialogTitle>
            <DialogDescription>
              Download the project as a JSON file. Your work is already saved automatically — this is for backups and sharing.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label htmlFor="filename" className="text-sm font-medium">
                File name (optional)
              </label>
              <Input
                id="filename"
                placeholder="e.g., Main Street Splice"
                value={saveFileName}
                onChange={(e) => setSaveFileName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleSaveConfirm();
                  }
                }}
                data-testid="input-save-filename"
                autoFocus
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to use the project name
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setSaveDialogOpen(false);
                setSaveFileName("");
              }}
              data-testid="button-save-cancel"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveConfirm}
              data-testid="button-save-confirm"
            >
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Splice Naming Dialog — fresh start (main) or sub-splice naming */}
      <Dialog open={spliceNamingDialogOpen} onOpenChange={(open) => {
        if (!open) {
          // If dismissing the main-splice dialog, still enter context for sub, or set a default name for main
          if (spliceNamingContext === "main") {
            const name = spliceNamingInput.trim() || "Main Splice";
            localStorage.setItem(`spliceName-${mode}`, name);
            setMainSpliceName(name);
          } else if (spliceNamingContext === "sub" && pendingSpliceContextCable) {
            // Create/enter the sub-splice (renaming the source cable) without a splice name
            enterSubSplice(pendingSpliceContextCable, "");
            return;
          }
          setSpliceNamingDialogOpen(false);
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {spliceNamingContext === "main" ? "Name Your Splice" : "Name This Splice"}
            </DialogTitle>
            <DialogDescription>
              {spliceNamingContext === "main"
                ? "Give this splice project a name. You can change it later by clicking the name."
                : `Enter a name for the splice on ${pendingSpliceContextCable?.name ?? "this cable"}. It will appear as the node label in the splice tree.`}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="e.g., Print 2.4"
              value={spliceNamingInput}
              onChange={e => setSpliceNamingInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  if (spliceNamingContext === "main") {
                    const name = spliceNamingInput.trim() || "Main Splice";
                    localStorage.setItem(`spliceName-${mode}`, name);
                    setMainSpliceName(name);
                    setSpliceNamingDialogOpen(false);
                  } else if (pendingSpliceContextCable) {
                    enterSubSplice(pendingSpliceContextCable, spliceNamingInput);
                  }
                }
              }}
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            {spliceNamingContext === "sub" && (
              <Button variant="outline" onClick={() => {
                // Skip naming — still create/enter the sub-splice (and rename the source)
                if (pendingSpliceContextCable) {
                  enterSubSplice(pendingSpliceContextCable, "");
                } else {
                  setSpliceNamingDialogOpen(false);
                }
              }}>
                Skip
              </Button>
            )}
            <Button onClick={() => {
              if (spliceNamingContext === "main") {
                const name = spliceNamingInput.trim() || "Main Splice";
                localStorage.setItem(`spliceName-${mode}`, name);
                setMainSpliceName(name);
                setSpliceNamingDialogOpen(false);
              } else if (pendingSpliceContextCable) {
                enterSubSplice(pendingSpliceContextCable, spliceNamingInput);
              }
            }}>
              {spliceNamingContext === "main" ? "Set Name" : "Name & Enter"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
