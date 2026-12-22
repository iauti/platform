package com.iautilabs.platform.review

import android.app.Activity
import com.google.android.play.core.review.ReviewManagerFactory
import com.google.android.play.core.ktx.launchReview
import com.google.android.play.core.ktx.requestReview
import com.iautilabs.platform.Plugin
import com.iautilabs.platform.ReviewPresenter

/**
 * Shows Google Play's in-app review sheet. [activityProvider] returns the foreground activity
 * (Play needs one). Google decides whether the sheet really appears; the call returns either way.
 */
public class PlayReviewPresenter(
    private val activityProvider: () -> Activity?,
) : ReviewPresenter {
    override suspend fun requestReview() {
        val activity = activityProvider() ?: throw IllegalStateException("no foreground activity for the review sheet")
        val manager = ReviewManagerFactory.create(activity)
        val info = manager.requestReview()
        manager.launchReview(activity, info)
    }
}

/** [PlayReviewPresenter] as a plugin: `.use(playReviewPlugin { currentActivity })`. */
public fun playReviewPlugin(activityProvider: () -> Activity?): Plugin =
    Plugin(name = "play-review", reviewPresenter = PlayReviewPresenter(activityProvider))
