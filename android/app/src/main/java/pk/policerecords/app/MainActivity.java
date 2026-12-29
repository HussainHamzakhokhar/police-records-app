package pk.policerecords.app;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Screenshots and screen recording: allowed for everyone for now (owner's decision, December 2026).
     * Set to false to block both for everyone and to hide the app in the recent-apps screen.
     */
    private static final boolean ALLOW_SCREEN_CAPTURE = true;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        WebView.enableSlowWholeDocumentDraw(); // needed to draw PDF pages below the visible part
        registerPlugin(PoliceNativePlugin.class);
        super.onCreate(savedInstanceState);
        if (!ALLOW_SCREEN_CAPTURE) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        }
    }
}
