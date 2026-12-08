"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { MapContainer, TileLayer, FeatureGroup, Polygon, Popup } from "react-leaflet";
import { EditControl } from "react-leaflet-draw";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";

import { DownloadAreaRatesCsvButton } from "./download-area-rates-csv-button";
import {
  usePolygonsList,
  useZonesList,
  useCreatePolygon,
  useUpdatePolygon,
  useDeletePolygon,
  MapArea,
  useCreateZone,
  useCitiesList,
} from "@/hooks/use-foodgo";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Trash2, Edit2, Save, X, Plus, MapPin, Layers, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";

const editControlConfig = {
  remove: false,
};

const drawControlConfig = {
  rectangle: false,
  circle: false,
  circlemarker: false,
  marker: false,
  polyline: false,
  polygon: {
    allowIntersection: false,
    drawError: {
      color: "#e1e100",
      message: "<strong>Oh snap!<strong> you can't draw that!",
    },
    shapeOptions: {
      color: "#3b82f6",
    },
  },
};

export default function MapClientComponent() {
  const tCommon = useTranslations("admin.common");
  const { data: areasData, isLoading: areasLoading } = usePolygonsList();
  const { data: zonesData, isLoading: zonesLoading } = useZonesList();

  // Memoised, not `areasData || []`: a bare logical expression gets a NEW array
  // identity on every render, so every useMemo keyed on it re-runs each time and
  // exhaustive-deps warns on all of them. Same reason for `zones` below.
  const areas = useMemo(() => areasData || [], [areasData]);

  const createMutation = useCreatePolygon();
  const updateMutation = useUpdatePolygon();
  const deleteMutation = useDeletePolygon();

  const createZoneMutation = useCreateZone();
  const { data: citiesData } = useCitiesList();

  const [isZoneModalOpen, setIsZoneModalOpen] = useState(false);
  const [newZoneForm, setNewZoneForm] = useState({ name: "", cityId: "" });
  const [pendingLayer, setPendingLayer] = useState<any>(null);

  const featureGroupRef = useRef<any>(null);

  const [selectedArea, setSelectedArea] = useState<MapArea | null>(null);
  const selectedAreaRef = useRef(selectedArea);
  useEffect(() => {
    selectedAreaRef.current = selectedArea;
  }, [selectedArea]);

  // Which sidebar tab is open, and which zone (if any) the map + area list are
  // scoped to. Declared HERE rather than beside the other zone derivations
  // because viewablePolygons dims on zoneFilter and is defined above them.
  const [sidebarTab, setSidebarTab] = useState("areas");
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  // Narrows the sidebar lists only — the map keeps every polygon so a search
  // never hides the neighbours you need to see an area's position against.
  const [listSearch, setListSearch] = useState("");
  const zoneFilterRef = useRef(zoneFilter);
  useEffect(() => {
    zoneFilterRef.current = zoneFilter;
  }, [zoneFilter]);

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<{ name: string; basePrice: string; zoneId: string }>({
    name: "",
    basePrice: "",
    zoneId: "",
  });

  const [newPolygonCoords, setNewPolygonCoords] = useState<any>(null);
  const newPolygonCoordsRef = useRef(newPolygonCoords);
  useEffect(() => {
    newPolygonCoordsRef.current = newPolygonCoords;
  }, [newPolygonCoords]);
  const editablePolygons = useMemo(() => {
    return areas
      ?.filter((a) => a.id === selectedArea?.id)
      .map((area) => {
        if (!area.polygon || area.polygon.type !== "Polygon") return null;
        const positions = area.polygon.coordinates[0].map((coord: number[]) => [
          coord[1],
          coord[0],
        ]);
        return (
          <Polygon
            key={`edit-${area.id}`}
            positions={positions}
            pathOptions={{ areaId: area.id, color: "#ef4444" } as any}
            eventHandlers={{
              click: () => {
                setSelectedArea(area);
                setIsEditing(false);
              },
            }}
          >
            <Popup>
              <strong>{area.name}</strong>
              <br />
              Base Price: {area.basePrice || "None"}
              <br />
              Zone ID: {area.zoneId}
            </Popup>
          </Polygon>
        );
      });
  }, [areas, selectedArea]);

  const viewablePolygons = useMemo(() => {
    return areas
      ?.filter((a) => a.id !== selectedArea?.id)
      .map((area) => {
        if (!area.polygon || area.polygon.type !== "Polygon") return null;
        const positions = area.polygon.coordinates[0].map((coord: number[]) => [
          coord[1],
          coord[0],
        ]);
        let hash = 0;
        for (let i = 0; i < area.id.length; i++) {
          hash = area.id.charCodeAt(i) + ((hash << 5) - hash);
        }
        const hue = Math.abs(hash % 360);
        const defaultColor = `hsl(${hue}, 70%, 50%)`;

        // Outside the filtered zone: still drawn, but receded. Hiding them
        // entirely would make the filter look like data loss.
        const dimmed = zoneFilter !== null && area.zoneId !== zoneFilter;

        return (
          <Polygon
            key={`view-${area.id}`}
            positions={positions}
            pathOptions={
              {
                areaId: area.id,
                color: defaultColor,
                opacity: dimmed ? 0.25 : 1,
                fillOpacity: dimmed ? 0.05 : 0.2,
              } as any
            }
            eventHandlers={{
              click: () => {
                setSelectedArea(area);
                setIsEditing(false);
              },
            }}
          >
            <Popup>
              <strong>{area.name}</strong>
              <br />
              Base Price: {area.basePrice || "None"}
              <br />
              Zone ID: {area.zoneId}
            </Popup>
          </Polygon>
        );
      });
  }, [areas, selectedArea, zoneFilter]);
  const zones = useMemo(() => zonesData?.items || [], [zonesData]);

  // ── Zone lookups feeding the sidebar ───────────────────────────────────────
  const zoneNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const z of zones) m.set(z.id, z.name);
    return m;
  }, [zones]);

  const cityNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of citiesData?.items ?? []) m.set(c.id, c.name);
    return m;
  }, [citiesData]);

  // How many of this zone's areas are DRAWN. Deliberately not "areas in the
  // zone": this page only loads areas that have a polygon, so a zone can hold
  // CSV-seeded areas that are not counted here. The label says "mapped".
  const mappedCountByZone = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of areas) m.set(a.zoneId, (m.get(a.zoneId) ?? 0) + 1);
    return m;
  }, [areas]);

  const sortedZones = useMemo(
    () => [...zones].sort((a, b) => a.name.localeCompare(b.name)),
    [zones]
  );

  const visibleAreas = useMemo(
    () => (zoneFilter ? areas.filter((a) => a.zoneId === zoneFilter) : areas),
    [areas, zoneFilter]
  );

  const listQuery = listSearch.trim().toLowerCase();

  const listedAreas = useMemo(() => {
    if (!listQuery) return visibleAreas;
    return visibleAreas.filter((a) =>
      [a.name, a.areaKey, zoneNameById.get(a.zoneId), a.basePrice?.toString()]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(listQuery)
    );
  }, [visibleAreas, listQuery, zoneNameById]);

  const listedZones = useMemo(() => {
    if (!listQuery) return sortedZones;
    return sortedZones.filter((z) =>
      [z.name, z.cityId ? cityNameById.get(z.cityId) : null]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(listQuery)
    );
  }, [sortedZones, listQuery, cityNameById]);

  // Any in-flight write. Changing the filter mid-save would move the selection
  // out from under a request that is about to come back and repaint.
  const isBusy = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending;

  // Selecting a zone scopes the map and the area list to it. If the currently
  // selected area belongs to a different zone the selection is dropped, so the
  // details panel can never describe an area the map is no longer showing.
  const applyZoneFilter = (zoneId: string | null) => {
    if (isBusy) return;
    setZoneFilter(zoneId);
    if (zoneId && selectedArea && selectedArea.zoneId !== zoneId) {
      setSelectedArea(null);
      setIsEditing(false);
    }
  };

  // Reset Leaflet icon paths
  useEffect(() => {
    delete (L.Icon.Default.prototype as any)._getIconUrl;
    L.Icon.Default.mergeOptions({
      iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
      iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
      shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
    });
  }, []);

  // Dynamically disable the draw polygon button if there's an unsaved polygon
  useEffect(() => {
    const drawPolygonBtn = document.querySelector(".leaflet-draw-draw-polygon") as HTMLElement;
    if (drawPolygonBtn) {
      if (newPolygonCoords) {
        drawPolygonBtn.classList.add("leaflet-disabled");
        drawPolygonBtn.style.pointerEvents = "none";
        drawPolygonBtn.style.opacity = "0.5";
        drawPolygonBtn.setAttribute("title", "Please save your pending area first");
      } else {
        drawPolygonBtn.classList.remove("leaflet-disabled");
        drawPolygonBtn.style.pointerEvents = "auto";
        drawPolygonBtn.style.opacity = "1";
        drawPolygonBtn.setAttribute("title", "Draw a polygon");
      }
    }
  }, [newPolygonCoords]);

  const handleCreated = useCallback((e: any) => {
    const { layerType, layer } = e;
    if (layerType === "polygon") {
      // Enforce saving before drawing a new one
      if (newPolygonCoordsRef.current) {
        toast.error("Please save or cancel your pending area before drawing a new one.");
        if (featureGroupRef.current) {
          featureGroupRef.current.removeLayer(layer);
        }
        return;
      }

      // GeoJSON format expects [lng, lat]
      const geojson = layer.toGeoJSON();
      setNewPolygonCoords(geojson.geometry);
      setPendingLayer(layer);

      // Assign a random color immediately so unsaved polygons are distinct
      const hue = Math.floor(Math.random() * 360);
      layer.setStyle({ color: `hsl(${hue}, 70%, 50%)` });

      setIsEditing(true);
      setEditForm({ name: "", basePrice: "", zoneId: "" });
      setSelectedArea(null);

      // Attach a temp property so if the user clicks "Edit" before saving, we can find it
      layer.options = layer.options || {};
      layer.options.isPending = true;
    }
  }, []);

  const lastSaveTimeRef = useRef<{ [id: string]: number }>({});

  const handleEdited = useCallback(
    (e: any) => {
      const layers = e.layers;
      const now = Date.now();

      layers.eachLayer((layer: any) => {
        // Safely get the areaId that we attached to this layer during render.
        // If it got lost due to React re-renders, we know the only editable layer MUST be the selectedArea.
        const editedAreaId = layer.options?.areaId || selectedAreaRef.current?.id;

        const geojson = layer.toGeoJSON();

        if (editedAreaId) {
          const lastSave = lastSaveTimeRef.current[editedAreaId] || 0;
          // If we saved this exact polygon less than 1 second ago, completely block this duplicate event!
          if (now - lastSave < 1000) {
            return;
          }
          lastSaveTimeRef.current[editedAreaId] = now;

          updateMutation.mutate(
            {
              id: editedAreaId,
              polygon: geojson.geometry,
            },
            {
              onSuccess: () => toast.success("Polygon coordinates updated"),
              onError: () => toast.error("Failed to update polygon"),
            }
          );
        } else if (newPolygonCoordsRef.current && !editedAreaId) {
          // If there is no areaId, this is the currently pending/unsaved polygon!
          // Update the React state so that when the form is submitted, it uses the new edited coordinates.
          setNewPolygonCoords(geojson.geometry);
        }
      });
    },
    [updateMutation.mutate]
  );

  const handleDeleted = useCallback((e: any) => {
    // Handling deletion from the map UI control
  }, []);

  const handleSave = () => {
    if (!editForm.name || !editForm.zoneId || !editForm.basePrice) {
      toast.error("Name, Zone, and Base Price are required");
      return;
    }

    if (selectedArea) {
      updateMutation.mutate(
        {
          id: selectedArea.id,
          name: editForm.name,
          basePrice: editForm.basePrice ? Number(editForm.basePrice) : undefined,
        },
        {
          onSuccess: () => {
            toast.success("Area updated");
            setIsEditing(false);
            setSelectedArea(null);
          },
        }
      );
    } else if (newPolygonCoords) {
      createMutation.mutate(
        {
          name: editForm.name,
          zoneId: editForm.zoneId,
          basePrice: editForm.basePrice ? Number(editForm.basePrice) : undefined,
          polygon: newPolygonCoords,
        },
        {
          onSuccess: () => {
            toast.success("Area created");
            setIsEditing(false);
            setNewPolygonCoords(null);
            // Remove ONLY the drawn temporary layer
            if (pendingLayer && featureGroupRef.current) {
              featureGroupRef.current.removeLayer(pendingLayer);
            }
            setPendingLayer(null);
          },
          onError: (err: any) => {
            toast.error(err.response?.data?.message || "Failed to create area");
          },
        }
      );
    }
  };

  const handleDelete = (id: string) => {
    if (confirm("Are you sure you want to delete this area completely?")) {
      deleteMutation.mutate(id, {
        onSuccess: () => {
          toast.success("Area deleted");
          if (selectedArea?.id === id) {
            setSelectedArea(null);
            setIsEditing(false);
          }
        },
      });
    }
  };

  const handleCreateZone = () => {
    if (!newZoneForm.name) {
      toast.error("Zone Name is required");
      return;
    }
    if (!newZoneForm.cityId) {
      toast.error("City is required");
      return;
    }

    // Generate slug from name
    const slug = newZoneForm.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    createZoneMutation.mutate(
      { ...newZoneForm, slug, cityId: newZoneForm.cityId },
      {
        onSuccess: (data) => {
          toast.success("Zone Created Successfully!");
          setEditForm((prev) => ({ ...prev, zoneId: data.id }));
          setIsZoneModalOpen(false);
          setNewZoneForm({ name: "", cityId: "" });
        },
        onError: (err: any) => {
          toast.error(err.response?.data?.message || "Failed to create zone");
        },
      }
    );
  };

  return (
    <div className="flex h-full w-full gap-4">
      {/* Map Section */}
      <div className="flex-1 rounded-xl overflow-hidden border shadow-sm relative">
        <MapContainer
          center={[24.8607, 67.0011]} // Default Karachi
          zoom={12}
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FeatureGroup ref={featureGroupRef}>
            <EditControl
              position="topright"
              onCreated={handleCreated}
              onEdited={handleEdited}
              onEditStart={() => {
                setTimeout(() => setIsEditing(false), 10);
              }}
              onDeleted={handleDeleted}
              edit={editControlConfig}
              draw={drawControlConfig}
            />
            {/* ONLY the selected area is placed inside the editable FeatureGroup */}
            {editablePolygons}
          </FeatureGroup>

          {/* All other areas are placed outside, making them un-editable but still clickable */}
          <FeatureGroup>{viewablePolygons}</FeatureGroup>
        </MapContainer>
      </div>

      {/* Sidebar Section */}
      <div className="w-80 flex flex-col gap-4 overflow-y-auto">
        <Button className="w-full font-semibold shadow-sm" onClick={() => setIsZoneModalOpen(true)}>
          <Plus className="h-4 w-4 mr-2" /> Create New Zone
        </Button>

        {/* Export these areas as a rate card an admin can price and upload for
            any vendor. Unlike the sample template on the vendor page, the names
            here match real polygons, so the upload links each priced row to an
            area and lat/lng orders can resolve themselves. */}
        <DownloadAreaRatesCsvButton />

        <Dialog open={isZoneModalOpen} onOpenChange={setIsZoneModalOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Zone</DialogTitle>
              <DialogDescription className="hidden">
                Fill out the form below to create a new zone.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>
                  Zone Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  placeholder="e.g. Gulshan-e-Iqbal"
                  value={newZoneForm.name}
                  onChange={(e) => setNewZoneForm({ ...newZoneForm, name: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>
                  City <span className="text-red-500">*</span>
                </Label>
                <Select
                  value={newZoneForm.cityId}
                  onValueChange={(v) => setNewZoneForm({ ...newZoneForm, cityId: v })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select City" />
                  </SelectTrigger>
                  <SelectContent>
                    {citiesData?.items?.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsZoneModalOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreateZone} disabled={createZoneMutation.isPending}>
                {createZoneMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Create Zone
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Card className="flex-shrink-0">
          <CardHeader>
            <CardTitle>
              {isEditing ? (selectedArea ? "Edit Area" : "New Area") : "Area Details"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isEditing ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input
                    placeholder="e.g. Clifton Block 2"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Zone</Label>
                  <Select
                    disabled={!!selectedArea} // Prevent changing zone of existing area
                    value={editForm.zoneId}
                    onValueChange={(v) => setEditForm({ ...editForm, zoneId: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select Zone" />
                    </SelectTrigger>
                    <SelectContent>
                      {zonesLoading ? (
                        <Loader2 className="animate-spin h-4 w-4" />
                      ) : (
                        zones.map((z) => (
                          <SelectItem key={z.id} value={z.id}>
                            {z.name}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Base Price</Label>
                  <Input
                    type="number"
                    placeholder="e.g. 250"
                    value={editForm.basePrice}
                    onChange={(e) => setEditForm({ ...editForm, basePrice: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Coordinates</Label>
                  <textarea
                    className="flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                    readOnly
                    rows={3}
                    value={
                      newPolygonCoords
                        ? JSON.stringify(newPolygonCoords.coordinates[0])
                        : selectedArea?.polygon
                          ? JSON.stringify(selectedArea.polygon.coordinates[0])
                          : "No coordinates"
                    }
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    onClick={handleSave}
                    disabled={createMutation.isPending || updateMutation.isPending}
                  >
                    {createMutation.isPending || updateMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4 mr-2" />
                    )}
                    Save
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setIsEditing(false);
                      if (!selectedArea && pendingLayer && featureGroupRef.current) {
                        featureGroupRef.current.removeLayer(pendingLayer);
                        setNewPolygonCoords(null);
                        setPendingLayer(null);
                      }
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : selectedArea ? (
              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold text-lg">{selectedArea.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {zones.find((z) => z.id === selectedArea.zoneId)?.name || "Unknown Zone"}
                  </p>
                </div>
                <div>
                  <span className="font-medium">Base Price: </span>
                  <span>
                    {selectedArea.basePrice
                      ? `${selectedArea.basePrice} PKR`
                      : "N/A (Uses Zone Fallback)"}
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    variant="outline"
                    onClick={() => {
                      setIsEditing(true);
                      setEditForm({
                        name: selectedArea.name,
                        basePrice: selectedArea.basePrice?.toString() || "",
                        zoneId: selectedArea.zoneId,
                      });
                    }}
                  >
                    <Edit2 className="h-4 w-4 mr-2" /> Edit
                  </Button>
                  <Button
                    variant="destructive"
                    size="icon"
                    onClick={() => handleDelete(selectedArea.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setSelectedArea(null)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">
                <p>Select a polygon on the map to view details.</p>
                <p className="mt-2">
                  Use the drawing tools on the map to create a new delivery area.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Areas + Zones. Two tabs rather than a modal: the zone list is the
            map's legend and its filter, so it has to stay on screen while you
            click polygons, not sit behind a dialog that hides them. */}
        <Card className="flex-1 min-h-0 overflow-hidden flex flex-col gap-0 py-0">
          <Tabs
            value={sidebarTab}
            onValueChange={setSidebarTab}
            className="flex h-full min-h-0 flex-col gap-0"
          >
            <div className="border-b p-2">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="areas">
                  <MapPin className="h-3.5 w-3.5" /> Areas ({listedAreas.length})
                </TabsTrigger>
                <TabsTrigger value="zones">
                  <Layers className="h-3.5 w-3.5" /> Zones ({listedZones.length})
                </TabsTrigger>
              </TabsList>
              <div className="relative mt-2">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  placeholder={tCommon("search")}
                  aria-label={tCommon("search")}
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  className="ps-9 h-9 text-sm bg-card"
                />
              </div>
            </div>

            {zoneFilter && (
              <div className="flex items-center justify-between gap-2 border-b bg-primary/5 px-3 py-2">
                <span className="truncate text-xs">
                  Filtered to{" "}
                  <span className="font-medium">
                    {zoneNameById.get(zoneFilter) ?? "Unknown zone"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => applyZoneFilter(null)}
                  className="shrink-0 text-xs font-medium text-primary hover:underline"
                >
                  Show all
                </button>
              </div>
            )}

            <TabsContent value="areas" className="m-0 min-h-0 flex-1 overflow-y-auto p-2">
              {areasLoading ? (
                <div className="flex justify-center p-4">
                  <Loader2 className="animate-spin h-6 w-6" />
                </div>
              ) : listedAreas.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center p-4">
                  {listQuery
                    ? "No areas match your search."
                    : zoneFilter
                      ? "No areas mapped in this zone yet."
                      : "No areas mapped yet."}
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {listedAreas.map((area) => (
                    <div
                      key={area.id}
                      onClick={() => {
                        setSelectedArea(area);
                        setIsEditing(false);
                      }}
                      className={`p-2 rounded-md text-sm cursor-pointer transition-colors ${selectedArea?.id === area.id ? "bg-primary/10 font-medium" : "hover:bg-muted"}`}
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span className="truncate">{area.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {area.basePrice || "-"}
                        </span>
                      </div>
                      {/* Which zone an area sits in is the thing you cannot see
                          from the polygon itself. */}
                      <span className="text-xs text-muted-foreground">
                        {zoneNameById.get(area.zoneId) ?? "Unknown zone"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="zones" className="m-0 min-h-0 flex-1 overflow-y-auto p-2">
              {zonesLoading ? (
                <div className="flex justify-center p-4">
                  <Loader2 className="animate-spin h-6 w-6" />
                </div>
              ) : listedZones.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center p-4">
                  {listQuery ? "No zones match your search." : "No zones yet."}
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {listedZones.map((z) => {
                    const mapped = mappedCountByZone.get(z.id) ?? 0;
                    const city = z.cityId ? cityNameById.get(z.cityId) : null;
                    return (
                      <div
                        key={z.id}
                        onClick={() => applyZoneFilter(zoneFilter === z.id ? null : z.id)}
                        className={`p-2 rounded-md text-sm cursor-pointer transition-colors ${zoneFilter === z.id ? "bg-primary/10 font-medium" : "hover:bg-muted"}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">{z.name}</span>
                          <Badge
                            variant={mapped > 0 ? "secondary" : "outline"}
                            className="shrink-0 text-[10px]"
                          >
                            {mapped} mapped
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="truncate">{city ?? "No city"}</span>
                          {z.isActive === false && (
                            <Badge variant="destructive" className="text-[10px]">
                              Inactive
                            </Badge>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </Card>
      </div>
    </div>
  );
}
