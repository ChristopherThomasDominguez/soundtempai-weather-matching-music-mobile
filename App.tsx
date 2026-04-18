import { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StatusBar,
  Animated,
  Easing,
  Linking,
  StyleSheet,
  Dimensions,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as Location from "expo-location";
import { Ionicons } from "@expo/vector-icons";

// ── CONFIG ──────────────────────────────────────────────────────
const OPENWEATHER_API_KEY = "YOUR_OPENWEATHER_KEY_HERE";
const LASTFM_API_KEY      = "YOUR_LASTFM_KEY_HERE";
const ANTHROPIC_API_KEY   = "YOUR_ANTHROPIC_KEY_HERE"; // optional — falls back to static text if not set or invalid
// ────────────────────────────────────────────────────────────────

const { width: SCREEN_W } = Dimensions.get("window");

// ── TYPES ────────────────────────────────────────────────────────
type Mood = "energetic" | "happy" | "calm" | "melancholic" | "cozy" | "focused";

interface WeatherData {
  city: string;
  country: string;
  condition: string;
  description: string;
  temp: number;
  humidity: number;
  windSpeed: number;
  icon: string;
}

interface Track {
  name: string;
  artist: string;
  url: string;
  image: string;
}

// ── MOOD CLASSIFICATION ──────────────────────────────────────────
function classifyMood(weather: WeatherData): Mood {
  const c = weather.condition.toLowerCase();
  const t = weather.temp;

  if (c.includes("thunderstorm")) return "melancholic";
  if (c.includes("drizzle") || c.includes("rain")) return t < 55 ? "cozy" : "melancholic";
  if (c.includes("snow") || c.includes("sleet")) return "cozy";
  if (c.includes("mist") || c.includes("fog") || c.includes("haze")) return "focused";
  if (c.includes("cloud")) return t > 70 ? "calm" : "cozy";
  if (c.includes("clear") && t > 75) return "energetic";
  if (c.includes("clear") && t > 60) return "happy";
  if (c.includes("clear")) return "calm";
  return "calm";
}

const MOOD_META: Record<
  Mood,
  { label: string; tags: string[]; gradient: [string, string, string]; emoji: string; accent: string }
> = {
  energetic: {
    label: "Energetic",
    tags: ["energetic", "upbeat", "workout", "pump up"],
    gradient: ["#FF6B35", "#F7C59F", "#1a1a2e"],
    emoji: "⚡",
    accent: "#FF6B35",
  },
  happy: {
    label: "Happy",
    tags: ["happy", "feel good", "summer", "pop"],
    gradient: ["#FFD700", "#FFA500", "#1a1a2e"],
    emoji: "☀️",
    accent: "#FFD700",
  },
  calm: {
    label: "Calm",
    tags: ["chill", "ambient", "relaxing", "peaceful"],
    gradient: ["#4ECDC4", "#44A08D", "#0d1b2a"],
    emoji: "🌊",
    accent: "#4ECDC4",
  },
  melancholic: {
    label: "Melancholic",
    tags: ["sad", "rainy day", "indie", "emotional"],
    gradient: ["#6C63FF", "#3D3B8E", "#0a0a0f"],
    emoji: "🌧️",
    accent: "#6C63FF",
  },
  cozy: {
    label: "Cozy",
    tags: ["acoustic", "cozy", "folk", "coffee shop"],
    gradient: ["#C9886C", "#8B5E3C", "#1a1009"],
    emoji: "☕",
    accent: "#C9886C",
  },
  focused: {
    label: "Focused",
    tags: ["lofi", "study", "concentration", "instrumental"],
    gradient: ["#7B8CDE", "#3A4A8A", "#080d1f"],
    emoji: "🎧",
    accent: "#7B8CDE",
  },
};

// ── API CALLS ─────────────────────────────────────────────────────
async function fetchWeather(lat: number, lon: number): Promise<WeatherData> {
  const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${OPENWEATHER_API_KEY}&units=imperial`;
  const res = await fetch(url);
  const d = await res.json();
  return {
    city: d.name,
    country: d.sys.country,
    condition: d.weather[0].main,
    description: d.weather[0].description,
    temp: Math.round(d.main.temp),
    humidity: d.main.humidity,
    windSpeed: Math.round(d.wind.speed),
    icon: d.weather[0].icon,
  };
}

async function fetchTracks(mood: Mood): Promise<Track[]> {
  const meta = MOOD_META[mood];
  const tag = meta.tags[Math.floor(Math.random() * meta.tags.length)];
  const url = `https://ws.audioscrobbler.com/2.0/?method=tag.gettoptracks&tag=${encodeURIComponent(tag)}&api_key=${LASTFM_API_KEY}&format=json&limit=20`;
  const res = await fetch(url);
  const d = await res.json();
  const tracks = d.tracks?.track ?? [];
  return tracks.slice(0, 12).map((t: any) => ({
    name: t.name,
    artist: t.artist.name,
    url: t.url,
    image: t.image?.[2]?.["#text"] || "",
  }));
}

async function fetchAIDescription(weather: WeatherData, mood: Mood): Promise<string> {
  if (!ANTHROPIC_API_KEY || ANTHROPIC_API_KEY === "YOUR_ANTHROPIC_KEY_HERE") {
    return fallbackDescription(weather, mood);
  }
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 120,
        messages: [
          {
            role: "user",
            content: `Weather: ${weather.description}, ${weather.temp}°F, humidity ${weather.humidity}%, wind ${weather.windSpeed} mph in ${weather.city}.
Mood classification: ${mood}.
Write a single warm, poetic 2-sentence explanation of why this weather calls for ${MOOD_META[mood].label} music. Be specific and vivid. No quotes.`,
          },
        ],
      }),
    });
    const data = await res.json();
    return data.content?.[0]?.text ?? fallbackDescription(weather, mood);
  } catch {
    return fallbackDescription(weather, mood);
  }
}

function fallbackDescription(weather: WeatherData, mood: Mood): string {
  const descriptions: Record<Mood, string> = {
    energetic: `With ${weather.temp}°F sun blazing over ${weather.city}, your body wants to move. These tracks match that electric outdoor energy.`,
    happy: `Clear skies and ${weather.temp}°F in ${weather.city} — the perfect backdrop for feel-good sounds that keep your spirits high.`,
    calm: `The gentle conditions in ${weather.city} invite you to slow down. These ambient tracks mirror the peaceful atmosphere around you.`,
    melancholic: `${weather.description} in ${weather.city} has a way of making feelings surface. These songs sit with you in that reflective space.`,
    cozy: `Cold and ${weather.description.toLowerCase()} outside in ${weather.city} — the perfect excuse to wrap up with warm acoustic sounds.`,
    focused: `The misty, muted atmosphere in ${weather.city} is ideal for deep work. These lo-fi tracks help your mind find its groove.`,
  };
  return descriptions[mood];
}

// ── MAIN COMPONENT ───────────────────────────────────────────────
export default function App() {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [mood, setMood] = useState<Mood | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [aiDesc, setAiDesc] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    startPulse();
    loadData();
  }, []);

  function startPulse() {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1,    duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    ).start();
  }

  function animateIn() {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 600, easing: Easing.out(Easing.exp), useNativeDriver: true }),
    ]).start();
  }

  async function loadData() {
    try {
      fadeAnim.setValue(0);
      slideAnim.setValue(40);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setError("Location permission denied.");
        setLoading(false);
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const w   = await fetchWeather(loc.coords.latitude, loc.coords.longitude);
      const m   = classifyMood(w);
      const [t, desc] = await Promise.all([fetchTracks(m), fetchAIDescription(w, m)]);
      setWeather(w);
      setMood(m);
      setTracks(t);
      setAiDesc(desc);
      setLoading(false);
      setRefreshing(false);
      animateIn();
    } catch (e: any) {
      setError(e.message ?? "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    setLoading(true);
    await loadData();
  }

  if (loading) return <LoadingScreen pulse={pulseAnim} />;
  if (error)   return <ErrorScreen message={error} onRetry={loadData} />;
  if (!weather || !mood) return null;

  const meta = MOOD_META[mood];

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={meta.gradient} style={StyleSheet.absoluteFill} locations={[0, 0.45, 1]} />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* HEADER */}
        <Animated.View style={[styles.header, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
          <View>
            <Text style={styles.appName}>
              SoundTemp<Text style={[styles.appNameAccent, { color: meta.accent }]}>AI</Text>
            </Text>
            <Text style={styles.location}>📍 {weather.city}, {weather.country}</Text>
          </View>
          <TouchableOpacity onPress={handleRefresh} style={styles.refreshBtn} disabled={refreshing}>
            <Ionicons name="refresh" size={22} color="#fff" />
          </TouchableOpacity>
        </Animated.View>

        {/* WEATHER CARD */}
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
          <View style={[styles.card, { borderColor: meta.accent + "40" }]}>
            <View style={styles.weatherRow}>
              <View>
                <Text style={styles.temp}>{weather.temp}°F</Text>
                <Text style={styles.weatherDesc}>{weather.description}</Text>
                <View style={styles.weatherStats}>
                  <Text style={styles.stat}>💧 {weather.humidity}%</Text>
                  <Text style={styles.stat}>💨 {weather.windSpeed} mph</Text>
                </View>
              </View>
              <Image
                source={{ uri: `https://openweathermap.org/img/wn/${weather.icon}@2x.png` }}
                style={styles.weatherIcon}
                contentFit="contain"
              />
            </View>
          </View>
        </Animated.View>

        {/* MOOD PILL */}
        <Animated.View style={[styles.moodRow, { opacity: fadeAnim }]}>
          <View style={[styles.moodPill, { backgroundColor: meta.accent + "25", borderColor: meta.accent }]}>
            <Text style={styles.moodEmoji}>{meta.emoji}</Text>
            <Text style={[styles.moodLabel, { color: meta.accent }]}>{meta.label} Mood</Text>
          </View>
        </Animated.View>

        {/* AI INSIGHT CARD */}
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
          <View style={[styles.card, styles.aiCard, { borderColor: meta.accent + "30" }]}>
            <Text style={[styles.aiLabel, { color: meta.accent }]}>✦ AI Insight</Text>
            <Text style={styles.aiText}>{aiDesc}</Text>
          </View>
        </Animated.View>

        {/* TRACK LIST */}
        <Animated.View style={{ opacity: fadeAnim }}>
          <Text style={styles.sectionTitle}>Recommended for You</Text>
          {tracks.map((track, i) => (
            <TrackRow key={i} track={track} accent={meta.accent} index={i} />
          ))}
        </Animated.View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

// ── TRACK ROW ─────────────────────────────────────────────────────
function TrackRow({ track, accent, index }: { track: Track; accent: string; index: number }) {
  return (
    <TouchableOpacity
      style={styles.trackRow}
      onPress={() => track.url && Linking.openURL(track.url)}
      activeOpacity={0.75}
    >
      <Text style={[styles.trackIndex, { color: accent }]}>{String(index + 1).padStart(2, "0")}</Text>
      {track.image ? (
        <Image source={{ uri: track.image }} style={styles.trackImg} contentFit="cover" />
      ) : (
        <View style={[styles.trackImg, styles.trackImgPlaceholder]}>
          <Ionicons name="musical-note" size={18} color="#ffffff50" />
        </View>
      )}
      <View style={styles.trackInfo}>
        <Text style={styles.trackName} numberOfLines={1}>{track.name}</Text>
        <Text style={styles.trackArtist} numberOfLines={1}>{track.artist}</Text>
      </View>
      <Ionicons name="open-outline" size={16} color="#ffffff40" />
    </TouchableOpacity>
  );
}

// ── LOADING SCREEN ────────────────────────────────────────────────
function LoadingScreen({ pulse }: { pulse: Animated.Value }) {
  return (
    <View style={styles.centered}>
      <LinearGradient colors={["#0d1b2a", "#1a2a4a", "#0d1b2a"]} style={StyleSheet.absoluteFill} />
      <Animated.Text style={[styles.loadingEmoji, { transform: [{ scale: pulse }] }]}>🎵</Animated.Text>
      <Text style={styles.loadingText}>Reading your weather{"\n"}building your playlist…</Text>
      <ActivityIndicator color="#4ECDC4" style={{ marginTop: 24 }} />
    </View>
  );
}

// ── ERROR SCREEN ──────────────────────────────────────────────────
function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.centered}>
      <LinearGradient colors={["#1a0a0a", "#2a1010", "#0d0505"]} style={StyleSheet.absoluteFill} />
      <Text style={{ fontSize: 48, marginBottom: 16 }}>⚠️</Text>
      <Text style={[styles.loadingText, { color: "#ff6b6b" }]}>{message}</Text>
      <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
        <Text style={styles.retryText}>Try Again</Text>
      </TouchableOpacity>
    </View>
  );
}

// ── STYLES ────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root:                { flex: 1, backgroundColor: "#0d1b2a" },
  scroll:              { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 20 },
  header:              { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 },
  appName:             { fontSize: 32, fontWeight: "800", color: "#ffffff", letterSpacing: -1 },
  appNameAccent:       { fontWeight: "900" },
  location:            { fontSize: 13, color: "#ffffff90", marginTop: 2, fontWeight: "500" },
  refreshBtn:          { padding: 10, borderRadius: 20, backgroundColor: "#ffffff15" },
  card:                { backgroundColor: "#ffffff0f", borderRadius: 20, padding: 20, marginBottom: 14, borderWidth: 1, borderColor: "#ffffff15" },
  weatherRow:          { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  temp:                { fontSize: 52, fontWeight: "800", color: "#fff", letterSpacing: -2 },
  weatherDesc:         { fontSize: 16, color: "#ffffffb0", textTransform: "capitalize", marginTop: 2 },
  weatherStats:        { flexDirection: "row", gap: 14, marginTop: 10 },
  stat:                { fontSize: 13, color: "#ffffff80", fontWeight: "500" },
  weatherIcon:         { width: 90, height: 90 },
  moodRow:             { alignItems: "center", marginBottom: 14 },
  moodPill:            { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 30, borderWidth: 1 },
  moodEmoji:           { fontSize: 18 },
  moodLabel:           { fontSize: 15, fontWeight: "700", letterSpacing: 0.5 },
  aiCard:              {},
  aiLabel:             { fontSize: 11, fontWeight: "800", letterSpacing: 1.5, marginBottom: 8, textTransform: "uppercase" },
  aiText:              { fontSize: 15, color: "#ffffffcc", lineHeight: 24, fontStyle: "italic" },
  sectionTitle:        { fontSize: 18, fontWeight: "800", color: "#fff", marginBottom: 14, marginTop: 8, letterSpacing: -0.3 },
  trackRow:            { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#ffffff0d" },
  trackIndex:          { fontSize: 12, fontWeight: "700", width: 22, textAlign: "right" },
  trackImg:            { width: 44, height: 44, borderRadius: 8 },
  trackImgPlaceholder: { backgroundColor: "#ffffff15", justifyContent: "center", alignItems: "center" },
  trackInfo:           { flex: 1 },
  trackName:           { fontSize: 15, fontWeight: "600", color: "#fff" },
  trackArtist:         { fontSize: 13, color: "#ffffff70", marginTop: 2 },
  centered:            { flex: 1, justifyContent: "center", alignItems: "center", padding: 40 },
  loadingEmoji:        { fontSize: 64, marginBottom: 20 },
  loadingText:         { fontSize: 16, color: "#ffffffa0", textAlign: "center", lineHeight: 26 },
  retryBtn:            { marginTop: 28, backgroundColor: "#ff6b6b25", borderWidth: 1, borderColor: "#ff6b6b", paddingHorizontal: 28, paddingVertical: 12, borderRadius: 20 },
  retryText:           { color: "#ff6b6b", fontWeight: "700" },
});
