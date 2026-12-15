import type { TranslationKey } from "./en";

// Dholuo UI strings.
// Every value below is still the English text, copied on purpose: do not machine-translate.
// A native Dholuo speaker on the team replaces each line marked TODO.
export const luo: Record<TranslationKey, string> = {
  "nav.home": "Home", // TODO: translate to Dholuo
  "nav.diagnose": "Check crop", // TODO: translate to Dholuo
  "nav.drone": "Field view", // TODO: translate to Dholuo
  "nav.whatsapp": "WhatsApp", // TODO: translate to Dholuo
  "nav.about": "About", // TODO: translate to Dholuo
  "common.language": "Language", // TODO: translate to Dholuo
  "common.tagline": "An eagle's eye for every farm.", // TODO: translate to Dholuo
  "common.demoMode": "Demo mode", // TODO: translate to Dholuo
  "common.demoModeHint": "Showing sample results, not a live analysis.", // TODO: translate to Dholuo
  "common.retry": "Try again", // TODO: translate to Dholuo
  "common.copy": "Copy", // TODO: translate to Dholuo
  "common.copied": "Copied", // TODO: translate to Dholuo
  "common.shareWhatsApp": "Share on WhatsApp", // TODO: translate to Dholuo
  "common.errorTitle": "Something went wrong", // TODO: translate to Dholuo
  "common.errorPhoto": "We could not read that photo. Please try again or choose another photo.", // TODO: translate to Dholuo
  "common.footer": "Built at Norrsken Fixathon Nairobi 2026 · Food & Climate", // TODO: translate to Dholuo
  "day.0": "Sun", // TODO: translate to Dholuo
  "day.1": "Mon", // TODO: translate to Dholuo
  "day.2": "Tue", // TODO: translate to Dholuo
  "day.3": "Wed", // TODO: translate to Dholuo
  "day.4": "Thu", // TODO: translate to Dholuo
  "day.5": "Fri", // TODO: translate to Dholuo
  "day.6": "Sat", // TODO: translate to Dholuo
  "dayLong.0": "Sunday", // TODO: translate to Dholuo
  "dayLong.1": "Monday", // TODO: translate to Dholuo
  "dayLong.2": "Tuesday", // TODO: translate to Dholuo
  "dayLong.3": "Wednesday", // TODO: translate to Dholuo
  "dayLong.4": "Thursday", // TODO: translate to Dholuo
  "dayLong.5": "Friday", // TODO: translate to Dholuo
  "dayLong.6": "Saturday", // TODO: translate to Dholuo
  "day.today": "Today", // TODO: translate to Dholuo
  "day.tomorrow": "Tomorrow", // TODO: translate to Dholuo
  "landing.heroText": "Take a photo of a sick crop. Otenga AI finds the problem, checks your local weather, and tells you what to do and exactly when to do it.", // TODO: translate to Dholuo
  "landing.ctaDiagnose": "Check my crop", // TODO: translate to Dholuo
  "landing.ctaDrone": "Cooperative dashboard", // TODO: translate to Dholuo
  "landing.sampleLabel": "Example advice", // TODO: translate to Dholuo
  "landing.sampleAdvice": "Don't spray today, rain is coming tomorrow. Spray Friday morning.", // TODO: translate to Dholuo
  "landing.howTitle": "How it works", // TODO: translate to Dholuo
  "landing.step1Title": "Take a photo or fly a drone", // TODO: translate to Dholuo
  "landing.step1Text": "Snap a close photo of the sick leaf, or upload a drone image of the whole field.", // TODO: translate to Dholuo
  "landing.step2Title": "Otenga AI finds the problem", // TODO: translate to Dholuo
  "landing.step2Text": "The AI looks at the photo and names the pest, disease or shortage.", // TODO: translate to Dholuo
  "landing.step3Title": "Get advice timed to the weather", // TODO: translate to Dholuo
  "landing.step3Text": "You learn what to do and the best day to do it, in your own language.", // TODO: translate to Dholuo
  "landing.nameTitle": "Why “Otenga”?", // TODO: translate to Dholuo
  "landing.nameText": "Otenga means eagle in Dholuo. The eagle sees the whole land from above, spots the smallest detail, and acts at exactly the right moment.", // TODO: translate to Dholuo
  "landing.impactTitle": "Why it matters", // TODO: translate to Dholuo
  "landing.impact1Label": "of crops can be lost to pests and disease", // TODO: translate to Dholuo
  "landing.impact2Label": "from photo to advice", // TODO: translate to Dholuo
  "landing.impact3Label": "languages: Kiswahili, Dholuo, English", // TODO: translate to Dholuo
  "photo.title": "Take or upload a photo", // TODO: translate to Dholuo
  "photo.tip": "Take the photo close to the leaf, in daylight.", // TODO: translate to Dholuo
  "photo.take": "Take a photo", // TODO: translate to Dholuo
  "photo.change": "Change photo", // TODO: translate to Dholuo
  "photo.alt": "Your crop photo", // TODO: translate to Dholuo
  "crop.title": "Pick the crop", // TODO: translate to Dholuo
  "crop.maize": "Maize", // TODO: translate to Dholuo
  "crop.beans": "Beans", // TODO: translate to Dholuo
  "crop.tomatoes": "Tomatoes", // TODO: translate to Dholuo
  "crop.sorghum": "Sorghum", // TODO: translate to Dholuo
  "crop.cassava": "Cassava", // TODO: translate to Dholuo
  "crop.rice": "Rice", // TODO: translate to Dholuo
  "crop.kale": "Kale (sukuma wiki)", // TODO: translate to Dholuo
  "crop.other": "Other", // TODO: translate to Dholuo
  "location.title": "Where is the farm?", // TODO: translate to Dholuo
  "location.useMine": "Use my location", // TODO: translate to Dholuo
  "location.finding": "Finding your location...", // TODO: translate to Dholuo
  "location.found": "Using your current location", // TODO: translate to Dholuo
  "location.myLocation": "My location", // TODO: translate to Dholuo
  "location.failed": "We could not find your location. Please choose your county below.", // TODO: translate to Dholuo
  "location.orCounty": "Or choose your county", // TODO: translate to Dholuo
  "location.choose": "Choose a county", // TODO: translate to Dholuo
  "diagnose.title": "Check my crop", // TODO: translate to Dholuo
  "diagnose.intro": "Three quick steps, then Otenga tells you what to do and when.", // TODO: translate to Dholuo
  "diagnose.analyse": "Analyse my crop", // TODO: translate to Dholuo
  "diagnose.missing": "Add a photo, pick the crop and choose the location first.", // TODO: translate to Dholuo
  "diagnose.loading": "Otenga is looking at your crop...", // TODO: translate to Dholuo
  "diagnose.resultTitle": "Diagnosis", // TODO: translate to Dholuo
  "diagnose.noIssue": "No problem found", // TODO: translate to Dholuo
  "diagnose.severity": "Severity", // TODO: translate to Dholuo
  "diagnose.confidence": "Confidence", // TODO: translate to Dholuo
  "level.none": "None", // TODO: translate to Dholuo
  "level.low": "Low", // TODO: translate to Dholuo
  "level.medium": "Medium", // TODO: translate to Dholuo
  "level.high": "High", // TODO: translate to Dholuo
  "diagnose.whatToDo": "What to do", // TODO: translate to Dholuo
  "diagnose.whenToDo": "When to do it", // TODO: translate to Dholuo
  "weather.title": "7-day weather: {place}", // TODO: translate to Dholuo
  "weather.bestDay": "Best day", // TODO: translate to Dholuo
  "weather.rain": "rain", // TODO: translate to Dholuo
  "weather.chance": "chance of rain", // TODO: translate to Dholuo
  "weather.max": "max", // TODO: translate to Dholuo
  "diagnose.messageTitle": "Message for the farmer", // TODO: translate to Dholuo
  "diagnose.betterPhotoTitle": "We need a closer photo", // TODO: translate to Dholuo
  "diagnose.betterPhotoText": "Otenga could not see the leaf clearly. Move closer to the leaf, use daylight, and hold the phone steady.", // TODO: translate to Dholuo
  "diagnose.takeAnother": "Take another photo", // TODO: translate to Dholuo
  "diagnose.checkAnother": "Check another crop", // TODO: translate to Dholuo
  "drone.title": "Field health from above", // TODO: translate to Dholuo
  "drone.intro": "Upload a drone image of a field to see where the crop is healthy and where it needs attention.", // TODO: translate to Dholuo
  "drone.photoTitle": "Upload a drone image", // TODO: translate to Dholuo
  "drone.photoTip": "Use an image taken from straight above the field.", // TODO: translate to Dholuo
  "drone.choose": "Choose an image", // TODO: translate to Dholuo
  "drone.photoAlt": "Drone image of the field", // TODO: translate to Dholuo
  "drone.analyse": "Analyse the field", // TODO: translate to Dholuo
  "drone.missing": "Add an image, pick the crop and choose the location first.", // TODO: translate to Dholuo
  "drone.loading": "Otenga is flying over your field...", // TODO: translate to Dholuo
  "drone.original": "Original", // TODO: translate to Dholuo
  "drone.heatmap": "Health heatmap", // TODO: translate to Dholuo
  "drone.heatmapAlt": "Crop health heatmap of the field", // TODO: translate to Dholuo
  "drone.zonesTitle": "Field zones", // TODO: translate to Dholuo
  "drone.zonesHint": "Tap a zone to see its health score.", // TODO: translate to Dholuo
  "drone.zoneLabel": "{zone}: {status}, score {score}", // TODO: translate to Dholuo
  "drone.fieldScore": "Field health score", // TODO: translate to Dholuo
  "drone.summary": "Field summary", // TODO: translate to Dholuo
  "drone.flagged": "Flagged zones", // TODO: translate to Dholuo
  "drone.noFlagged": "No zones need attention right now.", // TODO: translate to Dholuo
  "drone.askFarmers": "Ask farmers to send close-up photos of flagged zones", // TODO: translate to Dholuo
  "drone.askMessage": "Otenga AI found possible problems in these parts of the field: {zones}. Please send a close-up photo of the leaves there.", // TODO: translate to Dholuo
  "drone.checkAnother": "Check another field", // TODO: translate to Dholuo
  "status.healthy": "Healthy", // TODO: translate to Dholuo
  "status.watch": "Watch", // TODO: translate to Dholuo
  "status.problem": "Problem", // TODO: translate to Dholuo
  "zone.north-west": "North-west", // TODO: translate to Dholuo
  "zone.north": "North", // TODO: translate to Dholuo
  "zone.north-east": "North-east", // TODO: translate to Dholuo
  "zone.west": "West", // TODO: translate to Dholuo
  "zone.centre": "Centre", // TODO: translate to Dholuo
  "zone.east": "East", // TODO: translate to Dholuo
  "zone.south-west": "South-west", // TODO: translate to Dholuo
  "zone.south": "South", // TODO: translate to Dholuo
  "zone.south-east": "South-east", // TODO: translate to Dholuo
  "whatsapp.title": "Otenga AI on WhatsApp", // TODO: translate to Dholuo
  "whatsapp.intro": "Farmers do not need a new app. They send a photo on WhatsApp and get advice back in their language.", // TODO: translate to Dholuo
  "whatsapp.play": "Play demo", // TODO: translate to Dholuo
  "whatsapp.replay": "Play again", // TODO: translate to Dholuo
  "whatsapp.tryIt": "Try it: send a photo to our WhatsApp number", // TODO: translate to Dholuo
  "whatsapp.qr": "QR code goes here", // TODO: translate to Dholuo
  "whatsapp.online": "online", // TODO: translate to Dholuo
  "whatsapp.typing": "typing...", // TODO: translate to Dholuo
  "whatsapp.photoAlt": "Maize leaves with holes from pest damage", // TODO: translate to Dholuo
  "whatsapp.open": "Open WhatsApp", // TODO: translate to Dholuo
  "whatsapp.chatLabel": "Demo chat between a farmer and Otenga AI", // TODO: translate to Dholuo
  "about.title": "About Otenga AI", // TODO: translate to Dholuo
  "about.problemTitle": "The problem", // TODO: translate to Dholuo
  "about.problemText": "Smallholder farmers lose a large share of their harvest to pests and diseases. Advice often comes too late, in the wrong language, or ignores the weather, so farmers spray just before rain and lose both money and crops.", // TODO: translate to Dholuo
  "about.solutionTitle": "Our solution", // TODO: translate to Dholuo
  "about.solutionText": "Otenga AI looks at a photo of the crop, names the problem, checks the local forecast and tells the farmer what to do and the best day to do it, in Kiswahili, Dholuo or English. Cooperatives can scan whole fields with drone images.", // TODO: translate to Dholuo
  "about.teamTitle": "The team", // TODO: translate to Dholuo
  "about.memberName": "Team member {n}", // TODO: translate to Dholuo
  "about.memberRole": "Role", // TODO: translate to Dholuo
  "about.photoPlaceholder": "Photo", // TODO: translate to Dholuo
  "about.trackTitle": "Our track: Food & Climate", // TODO: translate to Dholuo
  "about.trackText": "Built at the Norrsken Fixathon Nairobi 2026 to help farmers protect their harvest as the climate becomes harder to predict.", // TODO: translate to Dholuo
};
