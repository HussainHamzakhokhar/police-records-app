package pk.policerecords.app;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PoliceNativePlugin.class);
        super.onCreate(savedInstanceState);
        // Security: block screenshots / screen recording and hide the app's content
        // in the recent-apps screen, so records cannot be captured from the screen.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
    }
}
