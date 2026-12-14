package com.amagi.codebox;

import java.io.IOException;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public class UpdateReleaseTest {
    private JSONObject release() throws org.json.JSONException {
        JSONObject apk = new JSONObject().put("name", "amagi-codebox-v1.3.167-android.apk")
            .put("size", 350000).put("state", "uploaded").put("digest", "sha256:" + "a".repeat(64));
        return new JSONObject().put("tag_name", "v1.3.167").put("draft", false).put("prerelease", false)
            .put("assets", new JSONArray().put(new JSONObject().put("name", "windows.zip")).put(apk));
    }

    @Test public void selectsOnlyNewStableAndroidRelease() throws Exception {
        UpdateRelease next = UpdateRelease.parse(release(), 1003166);
        assertEquals("1.3.167", next.version);
        assertEquals(1003167, next.code);
        assertNull(UpdateRelease.parse(release(), 1003167));
        assertNull(UpdateRelease.parse(release(), 1004000));
        assertNull(UpdateRelease.parse(release().put("draft", true), 1));
        assertNull(UpdateRelease.parse(release().put("prerelease", true), 1));
    }

    @Test public void rejectsInvalidTags() {
        for (String tag : new String[]{"v1.3.167-rc1", "v1.3.1000", "v2100.0.1", "v0.0.0", "v1.03.167", "../apk"}) {
            assertThrows(IOException.class, () -> UpdateRelease.versionCode(tag));
        }
    }

    @Test public void rejectsIncompleteOrMismatchedAssets() throws org.json.JSONException {
        for (String field : new String[]{"name", "state", "size", "digest"}) {
            JSONObject data = release();
            data.getJSONArray("assets").getJSONObject(1).put(field, field.equals("size") ? 0 : "wrong");
            assertThrows(IOException.class, () -> UpdateRelease.parse(data, 1003166));
        }
    }
}
