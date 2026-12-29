package pk.policerecords.app;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Leave the launch-screen theme first, otherwise its title bar stays above the app.
        setTheme(R.style.AppTheme_NoActionBar);
        // Screenshots and screen recording start blocked, and the app is hidden in the recent-apps screen.
        // Only the Admin's setting can lift this, after sign-in (PoliceNativePlugin.setCapture).
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        WebView.enableSlowWholeDocumentDraw(); // needed to draw PDF pages below the visible part
        registerPlugin(PoliceNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
