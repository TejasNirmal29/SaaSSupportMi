export function buildGreeting(fullName: string): string {
  const timeZone = "Asia/Kolkata";
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone,
    }).format(new Date()),
  );

  const firstName = fullName.trim().split(/\s+/)[0];

  let period: string;
  if (hour < 12) period = "Good morning";
  else if (hour < 17) period = "Good afternoon";
  else period = "Good evening";

  // Motivational suffix rotates by day-of-week so it feels fresh
  const suffixes = [
    "Have a productive day! 🚀",
    "Hope your day goes smoothly! ✨",
    "Let's get things done! 💪",
    "Great to have you back! 😊",
    "Stay focused and crush it! 🎯",
    "Make today amazing! 🌟",
    "You've got this! 👊",
  ];
  const suffix = suffixes[new Date().getDay()];

  return `${period}, ${firstName}! ${suffix}`;
}
