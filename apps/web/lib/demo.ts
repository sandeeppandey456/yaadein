export type Prompt = { id: string; stage: string; question_en: string; question_hi: string; follow_ups: string[] };
export type Chapter = { id: string; stage: string; title: string; summary: string; body: string[] };

export const STAGES = [
  { key: "childhood", label: "Childhood", hindi: "बचपन", icon: "🪁" },
  { key: "family", label: "Family", hindi: "परिवार", icon: "🏠" },
  { key: "school", label: "School Days", hindi: "स्कूल", icon: "🎒" },
  { key: "youth", label: "Youth", hindi: "जवानी", icon: "🌅" },
  { key: "work", label: "Work & Dreams", hindi: "काम और सपने", icon: "🛠️" },
  { key: "love", label: "Love", hindi: "प्यार", icon: "❤️" },
  { key: "struggles", label: "Struggles", hindi: "संघर्ष", icon: "🌧️" },
  { key: "turning_points", label: "Turning Points", hindi: "मोड़", icon: "🧭" },
  { key: "wisdom", label: "Wisdom", hindi: "सीख", icon: "🪔" },
];

export const DEMO_PROMPTS: Prompt[] = [
  { id: "childhood-1", stage: "childhood", question_en: "Tell me about the house you grew up in. What did it smell like in the morning?", question_hi: "अपने बचपन के घर के बारे में बताइए। सुबह वहाँ कैसी खुशबू आती थी?", follow_ups: ["What happened next?", "Who else was there?", "Why does this memory still stay with you?"] },
  { id: "family-1", stage: "family", question_en: "Tell me about your mother — not as a mother, but as a person. What made her laugh?", question_hi: "अपनी माँ के बारे में बताइए — एक इंसान के रूप में।", follow_ups: ["What happened next?", "What did it feel like?"] },
  { id: "school-1", stage: "school", question_en: "Tell me about a teacher who changed something in you.", question_hi: "किस शिक्षक ने आपको बदला?", follow_ups: ["What happened next?"] },
  { id: "work-2", stage: "work", question_en: "What is the hardest you have ever worked, and was it worth it?", question_hi: "सबसे ज़्यादा मेहनत कब की?", follow_ups: ["What happened next?"] },
  { id: "turning_points-1", stage: "turning_points", question_en: "What is the one decision that split your life into 'before' and 'after'?", question_hi: "वह एक फ़ैसला जिसने ज़िंदगी बदल दी?", follow_ups: ["What happened next?"] },
  { id: "wisdom-4", stage: "wisdom", question_en: "How do you want to be remembered — in one honest sentence?", question_hi: "आपको कैसे याद किया जाए?", follow_ups: ["Why that sentence?"] },
];

export const DEMO_CHAPTERS: Chapter[] = [
  { id: "demo-1", stage: "childhood", title: "The House by the Railway Line",
    summary: "Wood smoke, chai, and a father's cycle bell at dawn.",
    body: [
      "The house I grew up in was a small house near the railway line in our town. Every morning my mother would light the chulha, and the whole courtyard smelled of wood smoke and chai.",
      "My father left for the factory before sunrise, and I still remember the sound of his cycle bell fading down the lane. We did not have much, but those mornings — I think they made me who I am.",
      "Even today, when I smell wood smoke somewhere, I am eight years old again, sitting on the steps, waiting for my glass of milk.",
    ] },
  { id: "demo-2", stage: "family", title: "Maa's Laugh",
    summary: "She laughed with her whole shoulders, usually at her own jokes.",
    body: [
      "People remember my mother as a serious woman, always working. But those of us who lived with her knew her laugh — it came from her shoulders first, before any sound.",
      "She would start laughing at her own joke halfway through telling it, and by the end none of us knew what the joke was. We were just laughing because she was.",
    ] },
  { id: "demo-3", stage: "turning_points", title: "The Train to Delhi",
    summary: "One unreserved ticket, and a life split into before and after.",
    body: [
      "I had forty rupees in my pocket and a letter from a cousin I had met twice. The train was six hours late, and in those six hours on the platform, I almost went back home three times.",
      "When it finally came, I climbed in without a reservation and sat by the door the whole way. That night, watching the fields go past in the dark, I decided I would not come back a failure. Everything since has been that promise, kept slowly.",
    ] },
];
