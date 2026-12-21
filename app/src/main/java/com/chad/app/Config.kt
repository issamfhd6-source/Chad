package com.chad.app

import android.content.Context

const val DEFAULT_WORKER_URL = "https://chad-brain.issamfhd6.workers.dev"

object CcAuth {
    @Volatile
    var key: String = ""
}

internal fun ccLoadKey(ctx: Context) {
    CcAuth.key = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        .getString("app_key", "").orEmpty()
}

internal fun ccSaveKey(ctx: Context, k: String) {
    CcAuth.key = k
    ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        .edit().putString("app_key", k).apply()
}

internal fun ccSeedUrl(ctx: Context) {
    val p = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
    if (p.getString("worker_url", "").orEmpty().isBlank()) {
        p.edit().putString("worker_url", DEFAULT_WORKER_URL).apply()
    }
    ccLoadKey(ctx)
}
