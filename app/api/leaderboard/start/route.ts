import { createLeaderboardHandlers, supabaseStore } from "@/lib/leaderboard-server";

export const POST = () => createLeaderboardHandlers({ store: supabaseStore(), salt: process.env.LEADERBOARD_SALT }).start();
