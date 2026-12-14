// Example plan for an imaginary story: a clinic's receptionist opens Saturday slots on a laptop, a
// patient books one on her phone, and the doctor sees the booking. Copy it next to scene.html as
// plan.js and replace everything: the times below come from no real recording.
//
// What the video shows: windows of the recording (seconds from its start), at a speed.
// c(page, from, to, speed, zoom, focus = 'pointer', extra)
// - page: an id given to record() in the instrumented spec
// - zoom: the zoom wanted for this shot (scaled down by zoomScale, and never more than fits the
//   area the pointer or the taps cover)
// - focus: 'pointer' (frame what the pointer or the taps cover), or a fixed [x, y] in page pixels
// - extra: { url, tabs: [titles], activeTab, cursor: false, mask: [x, y, w, h] }
const B = TIMELINE.base;
const c = (page, from, to, speed, zoom, focus = 'pointer', extra = {}) => ({ page, from: B + from, to: B + to, speed, zoom, focus, ...extra });

window.PLAN = {
  language: 'en',
  // The browser chrome around the pages: tab title and address bar
  site: { title: 'Clinic', url: 'clinic.example' },
  // One key per person; icon: a name from the library in scene.html (briefcase, graduation, music,
  // user, users, shield, cart, wrench, heart, code) or the inner markup of a 24x24 stroked <svg>
  personas: {
    reception: { who: 'Reception', what: 'Front desk', color: [79, 70, 229], icon: 'briefcase' },
    patient: { who: 'Maria', what: 'New patient', color: [13, 148, 136], icon: 'user' },
    doctor: { who: 'Dr. Lee', what: 'Physiotherapist', color: [225, 29, 72], icon: 'heart' }
  },
  // Recorded pages shown in the phone frame; every other page goes in the laptop
  phonePages: ['patient'],
  intro: 2.2,
  outro: 2.2,
  // Where the zoomed device's point of action is pulled to on the 1920x1080 stage (right of the titles)
  anchor: [1260, 560],
  zoomScale: 0.35, // share of each clip's zoom actually used: the page's structure must stay readable
  introText: 'Booking a Saturday appointment',
  outroText: 'Slots → booking → schedule',
  // Laptop at ~0.94x real time; the phone slower (~0.6x): a tap has no pointer travel before it.
  // Within a step, windows are contiguous (no cuts); the camera reframes at each boundary.
  steps: [
    { persona: 'reception', title: 'Reception opens Saturday slots', clips: [
      c('reception', 2.0, 6.0, 0.94, 1.5),
      c('reception', 6.0, 10.5, 0.94, 1.7),
      // The same slot form, filled again for each hour: twice the pace, never cut
      c('reception', 10.5, 22.0, 1.88, 1.6),
      c('reception', 22.0, 26.4, 0.94, 1.5)] },
    { persona: 'patient', title: 'Maria books a slot', clips: [
      c('patient', 27.0, 30.0, 0.6, 1.3, 'pointer', { url: 'mail.example' }),
      c('patient', 30.0, 34.5, 0.6, 1.4),
      c('patient', 34.5, 38.0, 0.6, 1.35)] },
    { persona: 'doctor', title: 'The doctor sees it in the schedule', clips: [
      c('doctor', 41.0, 44.5, 0.94, 1.5),
      // A still view of the result, without the pointer
      c('doctor', 44.5, 47.0, 0.94, 1.2, [720, 450], { cursor: false })] }
  ]
};
// No fixed length: the video lasts what its clips take at their speeds
PLAN.total = PLAN.intro + PLAN.outro + PLAN.steps.flatMap((s) => s.clips).reduce((sum, clip) => sum + (clip.to - clip.from) / clip.speed, 0);
