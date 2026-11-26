import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMapsLibrary,
  useMap,
  useAdvancedMarkerRef,
} from "@vis.gl/react-google-maps";
import {
  Search,
  MapPin,
  BookmarkPlus,
  Trash2,
  Navigation,
  X,
  Loader2,
} from "lucide-react";
import { SavedVenue } from "../types";
import { createId } from "../utils/helpers";

interface MapsVenuesViewProps {
  venues: SavedVenue[];
  onAddVenue: (venue: SavedVenue) => void;
  onRemoveVenue: (id: string) => void;
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

type MapsViewport = Parameters<
  NonNullable<ReturnType<typeof useMap>>["fitBounds"]
>[0];

interface PlaceSelection {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  viewport?: MapsViewport | null;
}

interface PlacePredictionLike {
  placeId?: string;
  text?: { text?: string };
  mainText?: { text?: string };
  secondaryText?: { text?: string };
  toPlace: () => {
    id?: string;
    displayName?: string;
    formattedAddress?: string;
    location?: { lat: () => number; lng: () => number };
    viewport?: MapsViewport | null;
    fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
  };
}

interface AutocompleteSuggestionLike {
  placePrediction?: PlacePredictionLike;
}

const DEFAULT_CENTER = { lat: 37.7749, lng: -122.4194 };
const DEFAULT_ZOOM = 12;

function isQuotaError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "string"
      ? err
      : JSON.stringify(err ?? "");
  return /OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|Quota|OverQuotaMapError/i.test(
    msg
  );
}

function triggerQuotaBanner() {
  window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
}

interface PlaceSearchBoxProps {
  onSelectPlace: (place: PlaceSelection) => void;
  onNotify: (title: string, tone?: "neutral" | "success" | "error") => void;
}

const PlaceSearchBox: React.FC<PlaceSearchBoxProps> = ({
  onSelectPlace,
  onNotify,
}) => {
  const placesLib = useMapsLibrary("places");
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestionLike[]>(
    []
  );
  const [isSearching, setIsSearching] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(false);

  const sessionTokenRef = useRef<unknown>(null);
  const requestIdRef = useRef(0);

  const ensureSessionToken = useCallback(() => {
    if (!placesLib) return null;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
    }
    return sessionTokenRef.current;
  }, [placesLib]);

  const resetSession = useCallback(() => {
    if (!placesLib) return;
    sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
  }, [placesLib]);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    const reqId = ++requestIdRef.current;
    setIsSearching(true);

    const timer = window.setTimeout(async () => {
      try {
        const token = ensureSessionToken();
        const res =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: token as never,
          });
        if (reqId !== requestIdRef.current) return;
        setSuggestions(
          (res.suggestions ?? []) as unknown as AutocompleteSuggestionLike[]
        );
        setOpenDropdown(true);
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        if (isQuotaError(err)) {
          triggerQuotaBanner();
        }
        setSuggestions([]);
      } finally {
        if (reqId === requestIdRef.current) {
          setIsSearching(false);
        }
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [query, placesLib, ensureSessionToken]);

  const handleChoose = async (suggestion: AutocompleteSuggestionLike) => {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;

    setOpenDropdown(false);
    setSuggestions([]);
    setIsSearching(true);

    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ["displayName", "formattedAddress", "location", "viewport", "id"],
      });

      const loc = place.location;
      if (!loc) {
        onNotify("Selected place does not include coordinates.", "error");
        return;
      }

      const selected: PlaceSelection = {
        placeId: place.id || createId("place"),
        name:
          place.displayName ||
          prediction.mainText?.text ||
          prediction.text?.text ||
          "Selected venue",
        address: place.formattedAddress || prediction.text?.text || "",
        lat: loc.lat(),
        lng: loc.lng(),
        viewport: place.viewport ?? null,
      };

      setQuery(selected.name);
      onSelectPlace(selected);
      resetSession();
    } catch (err) {
      if (isQuotaError(err)) {
        triggerQuotaBanner();
      }
      onNotify("Could not fetch place details from Google Maps.", "error");
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="relative">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (suggestions.length > 0) setOpenDropdown(true);
          }}
          placeholder="Search offsite venues, hotels, conference centers, or offices..."
          aria-label="Search meeting venues with Google Places"
          className="w-full pl-10 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
        />
        {isSearching ? (
          <Loader2 className="w-4 h-4 text-blue-500 animate-spin absolute right-3.5" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSuggestions([]);
              setOpenDropdown(false);
            }}
            aria-label="Clear place search"
            className="absolute right-2.5 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      {openDropdown && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-30 mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto"
        >
          {suggestions.map((s, idx) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            const mainText = pred.mainText?.text || pred.text?.text || "";
            const secondaryText = pred.secondaryText?.text || "";
            return (
              <li key={pred.placeId || idx}>
                <button
                  type="button"
                  onClick={() => handleChoose(s)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors flex items-start gap-2.5"
                >
                  <MapPin className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {mainText}
                    </span>
                    {secondaryText && (
                      <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                        {secondaryText}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

interface MapCameraSyncProps {
  target: {
    lat: number;
    lng: number;
    viewport?: MapsViewport | null;
  } | null;
}

const MapCameraSync: React.FC<MapCameraSyncProps> = ({ target }) => {
  const map = useMap();

  useEffect(() => {
    if (!map || !target) return;
    if (target.viewport) {
      map.fitBounds(target.viewport);
    } else {
      map.panTo({ lat: target.lat, lng: target.lng });
      map.setZoom(15);
    }
  }, [map, target]);

  return null;
};

interface MarkerWithInfoProps {
  position: { lat: number; lng: number };
  title: string;
  address: string;
  note?: string;
  isSelected: boolean;
  isSaved: boolean;
  onSelect: () => void;
  onClose: () => void;
}

const MarkerWithInfo: React.FC<MarkerWithInfoProps> = ({
  position,
  title,
  address,
  note,
  isSelected,
  isSaved,
  onSelect,
  onClose,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={title}
        onClick={onSelect}
      >
        <Pin
          background={isSaved ? "#2563EB" : "#0EA5E9"}
          borderColor={isSaved ? "#1D4ED8" : "#0284C7"}
          glyphColor="#FFFFFF"
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="max-w-xs text-slate-900 p-0.5">
            <div className="font-semibold text-sm leading-snug">{title}</div>
            {address && (
              <div className="text-xs text-slate-600 mt-1">{address}</div>
            )}
            {note && (
              <div className="text-xs text-blue-700 mt-1.5 font-medium">
                Note: {note}
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const MapsVenuesView: React.FC<MapsVenuesViewProps> = ({
  venues,
  onAddVenue,
  onRemoveVenue,
  onNotify,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";
  const [selectedPlace, setSelectedPlace] = useState<PlaceSelection | null>(
    null
  );
  const [activeMarkerId, setActiveMarkerId] = useState<string | null>(null);
  const [venueNote, setVenueNote] = useState("");
  const [cameraTarget, setCameraTarget] = useState<{
    lat: number;
    lng: number;
    viewport?: MapsViewport | null;
  } | null>(null);

  const handleSelectPlace = (place: PlaceSelection) => {
    setSelectedPlace(place);
    setActiveMarkerId("preview");
    setCameraTarget({
      lat: place.lat,
      lng: place.lng,
      viewport: place.viewport,
    });
  };

  const handleSaveSelected = () => {
    if (!selectedPlace) return;
    const duplicate = venues.some(
      (v) =>
        (selectedPlace.placeId && v.placeId === selectedPlace.placeId) ||
        (v.name === selectedPlace.name && v.address === selectedPlace.address)
    );
    if (duplicate) {
      onNotify("This venue is already saved in your meeting list.", "neutral");
      return;
    }

    const saved: SavedVenue = {
      id: createId("venue"),
      placeId: selectedPlace.placeId,
      name: selectedPlace.name,
      address: selectedPlace.address,
      lat: selectedPlace.lat,
      lng: selectedPlace.lng,
      note: venueNote.trim() || undefined,
    };

    onAddVenue(saved);
    setVenueNote("");
    setSelectedPlace(null);
    setActiveMarkerId(saved.id);
    onNotify(`Saved "${saved.name}" to meeting venues`, "success");
  };

  const handleFocusVenue = (venue: SavedVenue) => {
    setActiveMarkerId(venue.id);
    setCameraTarget({ lat: venue.lat, lng: venue.lng });
  };

  if (!apiKey) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 text-center space-y-3">
        <MapPin className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Google Maps key not configured
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Add <code className="font-mono text-xs">VITE_GOOGLE_MAPS_API_KEY</code>{" "}
          to your environment configuration to enable interactive venue search
          and mapping.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} language="en" region="US">
      <div className="space-y-6">
        {/* Search & Save Control Bar */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Offsite & Meeting Venue Planner
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Search live places with Google Places (New), inspect locations
                on the interactive map, and pin candidate meeting venues.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {venues.length} saved {venues.length === 1 ? "venue" : "venues"}
            </div>
          </div>

          <PlaceSearchBox
            onSelectPlace={handleSelectPlace}
            onNotify={onNotify}
          />

          {selectedPlace && (
            <div className="rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {selectedPlace.name}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                  {selectedPlace.address}
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                <input
                  type="text"
                  value={venueNote}
                  onChange={(e) => setVenueNote(e.target.value)}
                  placeholder="Optional note (e.g. Q3 Kickoff)"
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
                <button
                  type="button"
                  onClick={handleSaveSelected}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Save venue
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Map + Saved Venues Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
            <div className="h-[520px] w-full">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                defaultCenter={DEFAULT_CENTER}
                defaultZoom={DEFAULT_ZOOM}
                gestureHandling="greedy"
                disableDefaultUI={false}
                style={{ width: "100%", height: "100%" }}
              >
                <MapCameraSync target={cameraTarget} />

                {selectedPlace && (
                  <MarkerWithInfo
                    position={{
                      lat: selectedPlace.lat,
                      lng: selectedPlace.lng,
                    }}
                    title={selectedPlace.name}
                    address={selectedPlace.address}
                    isSelected={activeMarkerId === "preview"}
                    isSaved={false}
                    onSelect={() => setActiveMarkerId("preview")}
                    onClose={() => setActiveMarkerId(null)}
                  />
                )}

                {venues.map((venue) => (
                  <MarkerWithInfo
                    key={venue.id}
                    position={{ lat: venue.lat, lng: venue.lng }}
                    title={venue.name}
                    address={venue.address}
                    note={venue.note}
                    isSelected={activeMarkerId === venue.id}
                    isSaved={true}
                    onSelect={() => setActiveMarkerId(venue.id)}
                    onClose={() => setActiveMarkerId(null)}
                  />
                ))}
              </GoogleMap>
            </div>
          </div>

          <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col max-h-[520px]">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Saved Venues
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {venues.length}
              </span>
            </div>

            {venues.length === 0 ? (
              <div className="p-6 text-center space-y-2 my-auto">
                <MapPin className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No venues pinned yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Use the search bar above to look up real meeting rooms,
                  offices, or offsite destinations and save them here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800 overflow-y-auto flex-1">
                {venues.map((venue) => {
                  const isActive = activeMarkerId === venue.id;
                  return (
                    <li
                      key={venue.id}
                      className={`p-4 transition-colors ${
                        isActive
                          ? "bg-blue-50/60 dark:bg-blue-500/10"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleFocusVenue(venue)}
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {venue.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                            {venue.address}
                          </div>
                          {venue.note && (
                            <div className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                              {venue.note}
                            </div>
                          )}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleFocusVenue(venue)}
                            aria-label={`Center map on ${venue.name}`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onRemoveVenue(venue.id);
                              if (activeMarkerId === venue.id) {
                                setActiveMarkerId(null);
                              }
                            }}
                            aria-label={`Remove ${venue.name}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
      </div>
    </APIProvider>
  );
};
