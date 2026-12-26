import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import {
  createCustomPrompt,
  deleteCustomPrompt,
  getCustomPrompts,
  getJourneyProgress,
  getPrompts,
  getStorytellers,
  updateCustomPrompt,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { DEMO_PROMPTS, type Prompt } from "@/lib/demoPrompts";
import { STAGES, theme } from "@/lib/theme";

type Mode = "live" | "sample" | "offline";
type FilterKey = "all" | "todo" | "done";
type Progress = {
  answered: boolean;
  chapter_id?: string | null;
  chapter_title?: string | null;
  answers_count?: number;
  is_custom?: boolean;
};
type Notice = { kind: "ok" | "err"; text: string };

const STAGE_BLURBS: Record<string, string> = {
  childhood: "First memories, the home you knew, and the world before you grew up.",
  family: "The people who raised you, their habits, laughter, and quiet lessons.",
  school: "Classrooms, friendships, teachers, and the person you were becoming.",
  youth: "First freedoms, friendships, dreams, and the years of discovering yourself.",
  work: "First earnings, proud moments, mentors, and the work that shaped you.",
  love: "Care, companionship, and the relationships that changed how you see yourself.",
  struggles: "Hard seasons, the people who stood by you, and the strength you found.",
  turning_points: "Decisions and moments that split life into before and after.",
  wisdom: "What you know now, and what you hope your family will always remember.",
};

function questionText(p: Prompt) {
  return p.question || p.question_en;
}

/** Journey tab: 8 guided questions in every life section, plus each
 *  account's own private questions. Logged in, every card shows whether it
 *  has been answered; logged out, a rich sample journey is still browsable. */
export default function Journey() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const loggedIn = Boolean(user);

  const [prompts, setPrompts] = useState<Prompt[]>(DEMO_PROMPTS);
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [mode, setMode] = useState<Mode>("sample");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [activeStage, setActiveStage] = useState("all");
  const [filter, setFilter] = useState<FilterKey>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Prompt | null>(null);
  const [form, setForm] = useState({ stage: "childhood", question: "", question_hi: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadedRef = useRef(false);
  const requestRef = useRef(0);

  const loadJourney = useCallback(async (silent = false) => {
    const reqId = ++requestRef.current;
    if (!silent) setLoading(true);
    try {
      const builtIn = (await getPrompts()) as Prompt[];
      let custom: Prompt[] = [];
      if (loggedIn) {
        custom = (await getCustomPrompts().catch(() => [])) as Prompt[];
      }
      const mergedProgress: Record<string, Progress> = {};
      if (loggedIn) {
        try {
          const storytellers = await getStorytellers();
          for (const st of storytellers || []) {
            const journey = await getJourneyProgress(st.id).catch(() => null);
            if (reqId !== requestRef.current) return;
            if (!journey) continue;
            for (const [pid, value] of Object.entries<Progress>(journey.progress || {})) {
              if (value?.answered && !mergedProgress[pid]?.answered) mergedProgress[pid] = value;
              else if (!mergedProgress[pid]) mergedProgress[pid] = value;
            }
          }
        } catch {
          // Keep the question list even if progress cannot be fetched.
        }
      }
      if (reqId !== requestRef.current) return;
      const combined = [...(builtIn || []), ...custom];
      setPrompts(combined.length ? combined : DEMO_PROMPTS);
      setProgress(mergedProgress);
      setMode(loggedIn ? "live" : "sample");
      loadedRef.current = true;
    } catch {
      if (reqId !== requestRef.current) return;
      setPrompts(DEMO_PROMPTS);
      setProgress({});
      setMode("offline");
    } finally {
      if (reqId === requestRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [loggedIn]);

  useFocusEffect(useCallback(() => {
    if (authLoading) return;
    loadJourney(loadedRef.current);
  }, [authLoading, loadJourney, reloadKey]));

  const isLive = mode === "live";

  const stageRows = useMemo(() => {
    const map: Record<string, Prompt[]> = {};
    for (const stage of STAGES) {
      map[stage.key] = prompts.filter(p => p.stage === stage.key);
    }
    return map;
  }, [prompts]);

  const totalCount = prompts.length;
  const answeredCount = useMemo(
    () => (isLive ? prompts.filter(p => progress[p.id]?.answered).length : 0),
    [isLive, prompts, progress],
  );
  const pct = totalCount ? Math.round((answeredCount / totalCount) * 100) : 0;

  const sections = useMemo(() => {
    return STAGES.map(stage => {
      const all = stageRows[stage.key] || [];
      const done = isLive ? all.filter(p => progress[p.id]?.answered).length : 0;
      const qs = all.filter(p => {
        if (!isLive) return true;
        const answered = Boolean(progress[p.id]?.answered);
        if (filter === "done" && !answered) return false;
        if (filter === "todo" && answered) return false;
        return true;
      });
      return { stage, all, qs, done };
    }).filter(row => row.all.length > 0 && (activeStage === "all" || activeStage === row.stage.key));
  }, [activeStage, filter, isLive, progress, stageRows]);

  function openAdd(stage?: string) {
    if (!loggedIn) {
      Alert.alert(
        "Save your own questions",
        "Log in on the Home tab to add your own questions to any section. They stay private to your account.",
        [
          { text: "Not now", style: "cancel" },
          { text: "Go to Home", onPress: () => router.push("/") },
        ],
      );
      return;
    }
    setEditing(null);
    setForm({
      stage: stage || (activeStage !== "all" ? activeStage : "childhood"),
      question: "",
      question_hi: "",
    });
    setFormError("");
    setNotice(null);
    setModalOpen(true);
  }

  function openEdit(p: Prompt) {
    if (!loggedIn || !p.is_custom) return;
    setEditing(p);
    setForm({
      stage: p.stage,
      question: p.question_en || "",
      question_hi: p.question_hi || "",
    });
    setFormError("");
    setNotice(null);
    setModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setModalOpen(false);
    setEditing(null);
    setFormError("");
  }

  async function submitQuestion() {
    if (!loggedIn || saving) return;
    const question = form.question.trim();
    if (question.length < 3) {
      setFormError("Please write a question of at least 3 characters.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const payload = {
        question,
        stage: form.stage,
        question_hi: form.question_hi.trim(),
        language: "en",
      };
      if (editing) {
        const updated = (await updateCustomPrompt(editing.id, payload)) as Prompt;
        setPrompts(prev => prev.map(p => (p.id === updated.id ? updated : p)));
        setActiveStage(updated.stage);
        setNotice({ kind: "ok", text: "Your question was updated." });
      } else {
        const created = (await createCustomPrompt(payload)) as Prompt;
        const alreadyExists = prompts.some(p => p.id === created.id);
        setPrompts(prev => (prev.some(p => p.id === created.id) ? prev : [...prev, created]));
        setActiveStage(created.stage);
        setNotice({
          kind: "ok",
          text: alreadyExists
            ? "That question is already in this section."
            : "Your question is ready — answer it whenever you like.",
        });
      }
      setFilter("all");
      setModalOpen(false);
      setEditing(null);
    } catch (e: any) {
      setFormError(e?.message || "Could not save your question. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function removeQuestion(p: Prompt) {
    if (!loggedIn || deletingId) return;
    Alert.alert(
      "Delete your question?",
      `“${p.question_en}” will be removed from your journey.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeletingId(p.id);
            setNotice(null);
            try {
              await deleteCustomPrompt(p.id);
              setPrompts(prev => prev.filter(x => x.id !== p.id));
              setProgress(prev => {
                const next = { ...prev };
                delete next[p.id];
                return next;
              });
              setNotice({ kind: "ok", text: "Your question was removed." });
            } catch (e: any) {
              setNotice({ kind: "err", text: e?.message || "Could not delete that question." });
            } finally {
              setDeletingId(null);
            }
          },
        },
      ],
    );
  }

  function resetFilters() {
    setActiveStage("all");
    setFilter("all");
  }

  function startAddFromEmpty() {
    openAdd(activeStage !== "all" ? activeStage : undefined);
  }

  return (
    <>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setReloadKey(k => k + 1);
            }}
            colors={[theme.accent]}
            tintColor={theme.accent}
          />
        }
      >
        <View style={styles.hero}>
          <View style={styles.eyebrowPill}>
            <Text style={styles.eyebrow}>YOUR LIFE, ONE MEMORY AT A TIME</Text>
          </View>
          <Text style={styles.h1}>Your story journey</Text>
          <Text style={styles.sub}>
            Pick a gentle question from any chapter of life, or add a question of your own.
            Every answer becomes a page in your keepsake book.
          </Text>
          <TouchableOpacity style={styles.addBtn} activeOpacity={0.85} onPress={() => openAdd()}>
            <Text style={styles.addBtnText}>+ Add your own question</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={theme.accent} size="large" />
            <Text style={styles.loadingText}>Gathering gentle questions…</Text>
          </View>
        ) : (
          <>
            {isLive ? (
              <View style={styles.progressCard}>
                <View style={styles.progressTop}>
                  <View style={styles.progressCopy}>
                    <Text style={styles.progressLabel}>YOUR PROGRESS</Text>
                    <Text style={styles.progressTitle}>{pct}% of your journey told</Text>
                  </View>
                  <View style={styles.progressCount}>
                    <Text style={styles.progressCountNum}>{answeredCount}</Text>
                    <Text style={styles.progressCountOf}>of {totalCount}</Text>
                  </View>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${pct}%` as `${number}%` }]} />
                </View>
                <Text style={styles.progressHint}>
                  {answeredCount === 0
                    ? "Pick any question below to begin — there is no right order."
                    : "Keep going at your own pace. You can add another answer to any question later."}
                </Text>
              </View>
            ) : (
              <View style={[styles.progressCard, styles.sampleCard]}>
                <Text style={styles.sampleIcon}>📖</Text>
                <View style={styles.progressCopy}>
                  <Text style={styles.sampleTitle}>
                    {mode === "offline" ? "Sample questions" : "Explore the journey"}
                  </Text>
                  <Text style={styles.progressHint}>
                    {mode === "offline"
                      ? loggedIn
                        ? "We could not reach the server, so these are sample questions. Pull down to try again."
                        : "We could not reach the server, so these are sample questions. Log in on Home to save your answers."
                      : "Log in on Home to track answered questions, save your own questions, and record your stories."}
                  </Text>
                  {mode === "offline" ? (
                    <TouchableOpacity
                      style={styles.retryBtn}
                      onPress={() => {
                        setLoading(true);
                        setReloadKey(k => k + 1);
                      }}
                    >
                      <Text style={styles.retryBtnText}>Try again</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            )}

            {notice ? (
              <View style={[styles.notice, notice.kind === "ok" ? styles.noticeOk : styles.noticeErr]}>
                <Text style={[styles.noticeText, notice.kind === "ok" ? styles.noticeOkText : styles.noticeErrText]}>
                  {notice.text}
                </Text>
                <TouchableOpacity onPress={() => setNotice(null)} accessibilityLabel="Dismiss message">
                  <Text style={styles.noticeClose}>✕</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              <Pressable
                onPress={() => setActiveStage("all")}
                style={[styles.stageChip, activeStage === "all" && styles.stageChipActive]}
              >
                <Text style={[styles.stageChipText, activeStage === "all" && styles.stageChipTextActive]}>
                  ✦ All stages
                </Text>
                <Text style={[styles.stageChipCount, activeStage === "all" && styles.stageChipCountActive]}>
                  {totalCount}
                </Text>
              </Pressable>
              {STAGES.map(s => {
                const all = stageRows[s.key] || [];
                if (!all.length) return null;
                const done = isLive ? all.filter(p => progress[p.id]?.answered).length : 0;
                const active = activeStage === s.key;
                return (
                  <Pressable
                    key={s.key}
                    onPress={() => setActiveStage(s.key)}
                    style={[styles.stageChip, active && styles.stageChipActive]}
                  >
                    <Text style={[styles.stageChipText, active && styles.stageChipTextActive]}>
                      {s.icon} {s.label}
                    </Text>
                    <Text style={[styles.stageChipCount, active && styles.stageChipCountActive]}>
                      {isLive ? `${done}/${all.length}` : all.length}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {isLive ? (
              <View style={styles.filterRow}>
                {([
                  ["all", "All"],
                  ["todo", `To answer · ${totalCount - answeredCount}`],
                  ["done", `Answered · ${answeredCount}`],
                ] as [FilterKey, string][]).map(([key, label]) => (
                  <Pressable
                    key={key}
                    onPress={() => setFilter(key)}
                    style={[styles.filterPill, filter === key && styles.filterPillActive]}
                  >
                    <Text style={[styles.filterText, filter === key && styles.filterTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {sections.length === 0 ? (
              <View style={styles.empty}>
                <Text style={styles.emptyIcon}>🔎</Text>
                <Text style={styles.emptyTitle}>No questions match these filters</Text>
                <Text style={styles.emptyText}>
                  Try another section or clear the filters to see every question.
                </Text>
                <TouchableOpacity style={styles.emptyBtn} onPress={resetFilters}>
                  <Text style={styles.emptyBtnText}>Clear filters</Text>
                </TouchableOpacity>
              </View>
            ) : (
              sections.map(({ stage, all, qs, done }) => {
                const stagePct = all.length ? Math.round((done / all.length) * 100) : 0;
                return (
                  <View key={stage.key} style={styles.section}>
                    <View style={styles.sectionHead}>
                      <View style={styles.sectionTitleRow}>
                        <View style={styles.sectionIcon}>
                          <Text style={styles.sectionIconText}>{stage.icon}</Text>
                        </View>
                        <View style={styles.sectionTitleCopy}>
                          <Text style={styles.sectionTitle}>{stage.label}</Text>
                          <Text style={styles.sectionBlurb}>{STAGE_BLURBS[stage.key]}</Text>
                        </View>
                      </View>
                      <View style={styles.sectionMeta}>
                        {isLive ? (
                          <Text style={styles.sectionCount}>{done} of {all.length} answered</Text>
                        ) : (
                          <Text style={styles.sectionCount}>{all.length} questions</Text>
                        )}
                        <TouchableOpacity
                          style={styles.addSmall}
                          onPress={() => openAdd(stage.key)}
                          accessibilityLabel={`Add a question to ${stage.label}`}
                        >
                          <Text style={styles.addSmallText}>+ Add</Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    {isLive ? (
                      <View style={styles.stageTrack}>
                        <View style={[styles.stageFill, { width: `${stagePct}%` as `${number}%` }]} />
                      </View>
                    ) : null}

                    {qs.length === 0 ? (
                      <View style={styles.noMatch}>
                        <Text style={styles.noMatchText}>
                          No questions match this filter in {stage.label}.
                        </Text>
                      </View>
                    ) : (
                      qs.map(p => {
                        const q = questionText(p);
                        const answered = isLive && Boolean(progress[p.id]?.answered);
                        const answerCount = progress[p.id]?.answers_count || 0;
                        return (
                          <View
                            key={p.id}
                            style={[
                              styles.qCard,
                              answered && styles.qCardDone,
                              p.is_custom && styles.qCardCustom,
                            ]}
                          >
                            {p.is_custom || answered ? (
                              <View style={styles.badgeRow}>
                                {p.is_custom ? (
                                  <View style={styles.customBadge}>
                                    <Text style={styles.customBadgeText}>Your question</Text>
                                  </View>
                                ) : null}
                                {answered ? (
                                  <View style={styles.doneBadge}>
                                    <Text style={styles.doneBadgeText}>✓ Answered</Text>
                                  </View>
                                ) : null}
                                {answered && answerCount > 1 ? (
                                  <View style={styles.metaBadge}>
                                    <Text style={styles.metaBadgeText}>{answerCount} recordings</Text>
                                  </View>
                                ) : null}
                              </View>
                            ) : null}

                            <Text style={styles.qText}>{q}</Text>
                            {answered && progress[p.id]?.chapter_title ? (
                              <Text style={styles.chapterTitle}>
                                Chapter: “{progress[p.id].chapter_title}”
                              </Text>
                            ) : null}

                            <View style={styles.qActions}>
                              <Link
                                asChild
                                href={{
                                  pathname: "/record",
                                  params: { prompt: q, prompt_id: p.id },
                                }}
                              >
                                <TouchableOpacity style={styles.answerBtn} activeOpacity={0.85}>
                                  <Text style={styles.answerBtnText}>
                                    {answered ? "Record another answer" : "Answer by voice"}
                                  </Text>
                                </TouchableOpacity>
                              </Link>
                              {p.is_custom ? (
                                <>
                                  <TouchableOpacity
                                    style={styles.manageBtn}
                                    onPress={() => openEdit(p)}
                                    accessibilityLabel={`Edit question: ${p.question_en}`}
                                  >
                                    <Text style={styles.manageText}>Edit</Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    style={styles.manageBtn}
                                    disabled={deletingId === p.id}
                                    onPress={() => removeQuestion(p)}
                                    accessibilityLabel={`Delete question: ${p.question_en}`}
                                  >
                                    <Text style={[styles.manageText, styles.deleteText]}>
                                      {deletingId === p.id ? "…" : "Delete"}
                                    </Text>
                                  </TouchableOpacity>
                                </>
                              ) : null}
                            </View>
                          </View>
                        );
                      })
                    )}
                  </View>
                );
              })
            )}

            {isLive && sections.length > 0 ? (
              <TouchableOpacity style={styles.footerAdd} activeOpacity={0.85} onPress={() => openAdd()}>
                <Text style={styles.footerAddText}>+ Add another question of your own</Text>
              </TouchableOpacity>
            ) : null}
          </>
        )}
      </ScrollView>

      <Modal
        visible={modalOpen}
        animationType="slide"
        transparent
        onRequestClose={closeModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.modalHead}>
                <View style={styles.modalTitleCopy}>
                  <Text style={styles.modalEyebrow}>
                    {editing ? "EDIT QUESTION" : "YOUR OWN QUESTION"}
                  </Text>
                  <Text style={styles.modalTitle}>
                    {editing ? "Refine your question" : "Add a question"}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={closeModal}
                  accessibilityLabel="Close question form"
                >
                  <Text style={styles.closeText}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>Section</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.modalStages}
              >
                {STAGES.map(s => {
                  const active = form.stage === s.key;
                  return (
                    <Pressable
                      key={s.key}
                      onPress={() => setForm(f => ({ ...f, stage: s.key }))}
                      style={[styles.modalStage, active && styles.modalStageActive]}
                    >
                      <Text style={[styles.modalStageText, active && styles.modalStageTextActive]}>
                        {s.icon} {s.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={styles.fieldLabel}>Question</Text>
              <TextInput
                style={[styles.input, styles.inputMultiline]}
                multiline
                value={form.question}
                maxLength={1000}
                onChangeText={question => setForm(f => ({ ...f, question }))}
                placeholder="e.g. What did our family do every Sunday morning when I was little?"
                placeholderTextColor="#a18f7b"
                textAlignVertical="top"
                accessibilityLabel="Your question"
              />
              <Text style={styles.fieldHint}>
                Ask about a memory, a person, a place, or a moment you always wanted to remember.
              </Text>

              <Text style={styles.fieldLabel}>
                Hindi version <Text style={styles.optional}>(optional)</Text>
              </Text>
              <TextInput
                style={styles.input}
                value={form.question_hi}
                maxLength={1000}
                onChangeText={question_hi => setForm(f => ({ ...f, question_hi }))}
                placeholder="हिंदी में भी लिखें…"
                placeholderTextColor="#a18f7b"
                accessibilityLabel="Hindi version of your question"
              />

              {formError ? <Text style={styles.formError}>{formError}</Text> : null}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={closeModal}
                  disabled={saving}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    (saving || form.question.trim().length < 3) && styles.disabled,
                  ]}
                  disabled={saving || form.question.trim().length < 3}
                  onPress={submitQuestion}
                >
                  <Text style={styles.saveBtnText}>
                    {saving ? "Saving…" : editing ? "Save changes" : "Add question"}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.cream },
  content: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 64 },

  hero: { marginBottom: 18 },
  eyebrowPill: {
    alignSelf: "flex-start", backgroundColor: theme.accentSoft, borderWidth: 1,
    borderColor: "#f2d9c1", borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5,
    marginBottom: 12,
  },
  eyebrow: {
    color: theme.accent, fontSize: 10.5, fontWeight: "700", letterSpacing: 1.2,
  },
  h1: { fontSize: 38, lineHeight: 43, color: theme.ink, fontWeight: "400", letterSpacing: -0.5 },
  sub: { fontSize: 16, lineHeight: 25, color: theme.muted, marginTop: 10 },
  addBtn: {
    alignSelf: "flex-start", marginTop: 16, backgroundColor: theme.accent,
    borderRadius: 999, paddingVertical: 12, paddingHorizontal: 20,
    shadowColor: "#5a3c14", shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  addBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },

  loadingBox: { alignItems: "center", paddingVertical: 56, gap: 12 },
  loadingText: { color: theme.muted, fontSize: 15 },

  progressCard: {
    backgroundColor: theme.paper, borderWidth: 1, borderColor: theme.line,
    borderRadius: 20, padding: 18, marginBottom: 16,
    shadowColor: "#5a3c14", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  sampleCard: { flexDirection: "row", alignItems: "flex-start", gap: 13 },
  sampleIcon: {
    fontSize: 28, lineHeight: 34, backgroundColor: "#fff", borderWidth: 1,
    borderColor: theme.line, borderRadius: 14, width: 52, height: 52,
    textAlign: "center", overflow: "hidden",
  },
  progressTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  progressCopy: { flex: 1 },
  progressLabel: { color: theme.accent, fontSize: 10.5, fontWeight: "700", letterSpacing: 1.2 },
  progressTitle: { color: theme.ink, fontSize: 19, fontWeight: "600", marginTop: 4 },
  progressCount: {
    backgroundColor: theme.accentSoft, borderWidth: 1, borderColor: "#f0d5ba",
    borderRadius: 16, paddingHorizontal: 13, paddingVertical: 8, alignItems: "center",
  },
  progressCountNum: { color: theme.ink, fontSize: 22, fontWeight: "700", lineHeight: 25 },
  progressCountOf: { color: theme.muted, fontSize: 11 },
  progressTrack: {
    height: 8, borderRadius: 999, backgroundColor: "#efe2cf",
    overflow: "hidden", marginTop: 14,
  },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: theme.accent },
  progressHint: { color: theme.muted, fontSize: 13.5, lineHeight: 20, marginTop: 10 },
  sampleTitle: { color: theme.ink, fontSize: 17, fontWeight: "600" },
  retryBtn: {
    alignSelf: "flex-start", marginTop: 10, borderWidth: 1, borderColor: "#e1c8a8",
    borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7, backgroundColor: "#fff",
  },
  retryBtnText: { color: theme.accentDark, fontSize: 13, fontWeight: "600" },

  notice: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
    borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 14,
    borderWidth: 1,
  },
  noticeOk: { backgroundColor: "#f1f8ef", borderColor: "#cfe5c9" },
  noticeErr: { backgroundColor: "#fdf0ed", borderColor: "#f0c8bf" },
  noticeText: { flex: 1, fontSize: 13.5, lineHeight: 20 },
  noticeOkText: { color: theme.success },
  noticeErrText: { color: "#9b311c" },
  noticeClose: { color: theme.muted, fontSize: 15, paddingHorizontal: 4 },

  chips: { gap: 8, paddingVertical: 2, paddingRight: 6, marginBottom: 14 },
  stageChip: {
    flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1,
    borderColor: theme.line, backgroundColor: theme.paper, borderRadius: 999,
    paddingHorizontal: 13, paddingVertical: 9,
  },
  stageChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  stageChipText: { color: theme.muted, fontSize: 13, fontWeight: "600" },
  stageChipTextActive: { color: "#fff" },
  stageChipCount: {
    color: theme.muted, fontSize: 11, backgroundColor: "#f2e7d6",
    borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, overflow: "hidden",
  },
  stageChipCountActive: { color: "#fff", backgroundColor: "rgba(255,255,255,0.25)" },

  filterRow: { flexDirection: "row", gap: 6, marginBottom: 18 },
  filterPill: {
    flex: 1, alignItems: "center", justifyContent: "center", borderWidth: 1,
    borderColor: theme.line, backgroundColor: theme.paper, borderRadius: 999,
    paddingVertical: 9, paddingHorizontal: 6,
  },
  filterPillActive: { backgroundColor: "#fff", borderColor: theme.lineStrong },
  filterText: { color: theme.muted, fontSize: 12, fontWeight: "600" },
  filterTextActive: { color: theme.ink },

  section: {
    backgroundColor: "rgba(255,253,248,0.72)", borderWidth: 1, borderColor: theme.line,
    borderRadius: 20, padding: 14, marginBottom: 18,
  },
  sectionHead: { gap: 10, marginBottom: 12 },
  sectionTitleRow: { flexDirection: "row", alignItems: "flex-start", gap: 11 },
  sectionIcon: {
    width: 42, height: 42, borderRadius: 13, backgroundColor: theme.accentSoft,
    borderWidth: 1, borderColor: "#f0d5ba", alignItems: "center", justifyContent: "center",
  },
  sectionIconText: { fontSize: 20 },
  sectionTitleCopy: { flex: 1 },
  sectionTitle: { color: theme.ink, fontSize: 22, lineHeight: 27 },
  sectionBlurb: { color: theme.muted, fontSize: 13, lineHeight: 19, marginTop: 3 },
  sectionMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionCount: {
    color: theme.muted, fontSize: 12, backgroundColor: "#f5ebdb",
    borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: "hidden",
  },
  addSmall: {
    borderWidth: 1, borderColor: "#e1c8a8", backgroundColor: "#fff",
    borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6,
  },
  addSmallText: { color: theme.accentDark, fontSize: 12.5, fontWeight: "700" },
  stageTrack: {
    height: 5, borderRadius: 999, backgroundColor: "#efe2cf",
    overflow: "hidden", marginBottom: 12,
  },
  stageFill: { height: "100%", borderRadius: 999, backgroundColor: theme.accent },

  qCard: {
    backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line,
    borderRadius: 16, padding: 15, marginBottom: 10, gap: 9,
  },
  qCardDone: { borderColor: "#dcc9a8", backgroundColor: "#fffdf8" },
  qCardCustom: { borderColor: "#dfb88e", backgroundColor: "#fffaf2" },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  customBadge: {
    backgroundColor: "#f8e3cb", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3,
  },
  customBadgeText: { color: theme.accentDark, fontSize: 11, fontWeight: "700" },
  doneBadge: {
    backgroundColor: theme.successBg, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3,
  },
  doneBadgeText: { color: theme.success, fontSize: 11, fontWeight: "700" },
  metaBadge: {
    backgroundColor: "#f3ece0", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3,
  },
  metaBadgeText: { color: theme.muted, fontSize: 11, fontWeight: "600" },
  qText: { color: theme.ink, fontSize: 16.5, lineHeight: 24 },
  chapterTitle: { color: theme.accentDark, fontSize: 12.5, fontStyle: "italic", lineHeight: 18 },

  qActions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7, marginTop: 2 },
  answerBtn: {
    flexGrow: 1, backgroundColor: theme.accent, borderRadius: 999,
    paddingVertical: 10, paddingHorizontal: 15, alignItems: "center",
  },
  answerBtnText: { color: "#fff", fontSize: 13.5, fontWeight: "700" },
  manageBtn: {
    borderWidth: 1, borderColor: theme.line, backgroundColor: "#fff",
    borderRadius: 999, paddingVertical: 9, paddingHorizontal: 12,
  },
  manageText: { color: theme.muted, fontSize: 12.5, fontWeight: "600" },
  deleteText: { color: "#9b311c" },

  noMatch: {
    borderWidth: 1, borderStyle: "dashed", borderColor: theme.lineStrong,
    borderRadius: 14, padding: 16, alignItems: "center", marginBottom: 4,
  },
  noMatchText: { color: theme.muted, fontSize: 13.5, textAlign: "center" },

  empty: {
    backgroundColor: theme.paper, borderWidth: 1, borderStyle: "dashed",
    borderColor: theme.lineStrong, borderRadius: 20, padding: 28,
    alignItems: "center", marginTop: 6,
  },
  emptyIcon: { fontSize: 32, marginBottom: 8 },
  emptyTitle: { color: theme.ink, fontSize: 21, textAlign: "center" },
  emptyText: { color: theme.muted, fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 6 },
  emptyBtn: {
    marginTop: 14, backgroundColor: theme.accent, borderRadius: 999,
    paddingVertical: 10, paddingHorizontal: 18,
  },
  emptyBtnText: { color: "#fff", fontSize: 13.5, fontWeight: "700" },

  footerAdd: {
    borderWidth: 1.5, borderStyle: "dashed", borderColor: "#d9bc98",
    borderRadius: 16, paddingVertical: 15, alignItems: "center", marginTop: 2,
  },
  footerAddText: { color: theme.accentDark, fontSize: 14.5, fontWeight: "700" },

  modalBackdrop: {
    flex: 1, backgroundColor: "rgba(43,33,24,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: theme.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 20, paddingBottom: 26, maxHeight: "92%",
    shadowColor: "#2b2118", shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  modalHead: {
    flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between",
    gap: 12, marginBottom: 4,
  },
  modalTitleCopy: { flex: 1 },
  modalEyebrow: { color: theme.accent, fontSize: 10.5, fontWeight: "700", letterSpacing: 1.2 },
  modalTitle: { color: theme.ink, fontSize: 25, marginTop: 3 },
  closeBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: "#f3e8d8",
    alignItems: "center", justifyContent: "center",
  },
  closeText: { color: theme.muted, fontSize: 16, fontWeight: "600" },
  fieldLabel: { color: theme.ink, fontSize: 13.5, fontWeight: "600", marginTop: 14, marginBottom: 6 },
  optional: { color: theme.muted, fontWeight: "400" },
  modalStages: { gap: 7, paddingRight: 8, paddingBottom: 2 },
  modalStage: {
    borderWidth: 1, borderColor: theme.line, backgroundColor: "#fff",
    borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8,
  },
  modalStageActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  modalStageText: { color: theme.muted, fontSize: 12.5, fontWeight: "600" },
  modalStageTextActive: { color: "#fff" },
  input: {
    backgroundColor: "#fff", borderWidth: 1, borderColor: "#dfccb1",
    borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11,
    color: theme.ink, fontSize: 15.5,
  },
  inputMultiline: { minHeight: 92 },
  fieldHint: { color: theme.muted, fontSize: 12, lineHeight: 18, marginTop: 6 },
  formError: { color: "#a11", fontSize: 13.5, lineHeight: 19, marginTop: 10 },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 18 },
  cancelBtn: {
    flex: 1, borderWidth: 1, borderColor: theme.lineStrong, borderRadius: 999,
    paddingVertical: 13, alignItems: "center",
  },
  cancelBtnText: { color: theme.accentDark, fontSize: 15, fontWeight: "600" },
  saveBtn: {
    flex: 1.4, backgroundColor: theme.accent, borderRadius: 999,
    paddingVertical: 13, alignItems: "center",
  },
  saveBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.45 },
});
