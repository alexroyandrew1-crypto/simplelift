plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
    // Screenshot tests of the real Compose UI on the JVM (no emulator): ./gradlew :app:recordPaparazziDebug
    id("app.cash.paparazzi")
}

android {
    namespace = "app.simplelift.wear"
    compileSdk = 35
    defaultConfig {
        // Same applicationId as the phone app so Play serves both from one listing and the Wear OS
        // data layer connects them. Watch versionCodes live in the 1000+ range (phone is 20s) so they never collide.
        applicationId = "app.simplelift"
        minSdk = 30
        targetSdk = 35
        versionCode = 1002
        versionName = "45"
    }
    signingConfigs {
        create("release") {
            // Upload key. Values come from -P flags or ORG_GRADLE_PROJECT_* env vars, never from this file.
            val file = findProperty("SL_STORE_FILE") as String?
            if (file != null) {
                storeFile = file(file)
                storePassword = findProperty("SL_STORE_PASSWORD") as String?
                keyAlias = findProperty("SL_KEY_ALIAS") as String?
                keyPassword = findProperty("SL_KEY_PASSWORD") as String?
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            if (findProperty("SL_STORE_FILE") != null) signingConfig = signingConfigs.getByName("release")
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    // The app uses ComponentActivity only, no Fragments, so the Fragment-version check does not apply.
    lint { disable += "InvalidFragmentVersionForActivityResult" }
    testOptions { unitTests.isReturnDefaultValues = true }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.10.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.wear.compose:compose-material:1.4.0")
    implementation("androidx.wear.compose:compose-foundation:1.4.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("com.google.android.gms:play-services-wearable:19.0.0")
    implementation("androidx.security:security-crypto:1.0.0")
    implementation("androidx.health:health-services-client:1.1.0")
    implementation("com.google.guava:guava:33.3.1-android")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
}
