export type Prompt = { id: string; stage: string; question_en: string; question_hi: string;
  question?: string; translations?: Record<string, string>; follow_ups: string[] };
export const LANGUAGES = [
  { code: "en", label: "English" }, { code: "hi", label: "हिन्दी" },
  { code: "ta", label: "தமிழ்" }, { code: "te", label: "తెలుగు" },
  { code: "bn", label: "বাংলা" }, { code: "mr", label: "मराठी" },
];
export function promptQuestion(p: Prompt, lang: string) {
  if (lang === "hi") return p.question_hi || p.question_en;
  return p.translations?.[lang] || p.question || p.question_en;
}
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
  { id: "childhood-1", stage: "childhood", question_en: "Tell me about the house you grew up in. What did it smell like in the morning?", question_hi: "अपने बचपन के घर के बारे में बताइए। सुबह वहाँ कैसी खुशबू आती थी?", translations: {"ta": "நீங்கள் வளர்ந்த வீட்டைப் பற்றி சொல்லுங்கள். காலையில் அங்கு என்ன வாசனை வரும்?", "te": "మీరు పెరిగిన ఇంటి గురించి చెప్పండి. ఉదయం అక్కడ ఏ వాసన వచ్చేది?", "bn": "যে বাড়িতে বড় হয়েছেন তার কথা বলুন। সকালে সেখানে কীসের গন্ধ পাওয়া যেত?", "mr": "तुम्ही लहानाचे मोठे झालेल्या घराबद्दल सांगा. सकाळी तिथे कशाचा वास यायचा?"}, follow_ups: ["What happened next?", "Who else was there?", "Why does this memory still stay with you?"] },
  { id: "family-1", stage: "family", question_en: "Tell me about your mother — not as a mother, but as a person. What made her laugh?", question_hi: "अपनी माँ के बारे में बताइए — एक इंसान के रूप में।", translations: {"ta": "உங்கள் அம்மாவைப் பற்றி சொல்லுங்கள் — அம்மாவாக அல்ல, ஒரு மனிதராக. அவரைச் சிரிக்க வைத்தது எது?", "te": "మీ అమ్మ గురించి చెప్పండి — అమ్మగా కాదు, ఒక మనిషిగా. ఆమెను నవ్వించేది ఏమిటి?", "bn": "আপনার মায়ের কথা বলুন — মা হিসেবে নয়, একজন মানুষ হিসেবে। কী তাঁকে হাসাত?", "mr": "तुमच्या आईबद्दल सांगा — आई म्हणून नाही, एक व्यक्ती म्हणून. तिला हसवणारं काय होतं?"}, follow_ups: ["What happened next?", "What did it feel like?"] },
  { id: "school-1", stage: "school", question_en: "Tell me about a teacher who changed something in you.", question_hi: "किस शिक्षक ने आपको बदला?", translations: {"ta": "உங்களுக்குள் ஏதோ ஒன்றை மாற்றிய ஒரு ஆசிரியரைப் பற்றி சொல்லுங்கள்.", "te": "మీలో ఏదో మార్చిన ఒక ఉపాధ్యాయుడి గురించి చెప్పండి.", "bn": "এমন একজন শিক্ষকের কথা বলুন যিনি আপনার মধ্যে কিছু বদলে দিয়েছিলেন।", "mr": "तुमच्यात काहीतरी बदल घडवणाऱ्या एका शिक्षकाबद्दल सांगा."}, follow_ups: ["What happened next?"] },
  { id: "work-2", stage: "work", question_en: "What is the hardest you have ever worked, and was it worth it?", question_hi: "सबसे ज़्यादा मेहनत कब की?", follow_ups: ["What happened next?"] },
  { id: "turning_points-1", stage: "turning_points", question_en: "What is the one decision that split your life into 'before' and 'after'?", question_hi: "वह एक फ़ैसला जिसने ज़िंदगी बदल दी?", translations: {"ta": "உங்கள் வாழ்க்கையை 'முன்பு' மற்றும் 'பின்பு' எனப் பிரித்த அந்த ஒரு முடிவு எது?", "te": "మీ జీవితాన్ని 'ముందు' మరియు 'తర్వాత'గా విభజించిన ఆ ఒక్క నిర్ణయం ఏమిటి?", "bn": "কোন একটি সিদ্ধান্ত আপনার জীবনকে 'আগে' ও 'পরে'-তে ভাগ করে দিয়েছিল?", "mr": "तुमचं आयुष्य 'आधी' आणि 'नंतर' असं विभागणारा तो एक निर्णय कोणता?"}, follow_ups: ["What happened next?"] },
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
