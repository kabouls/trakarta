package id.trakarta.app;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        int barBg = Color.parseColor("#F7F8FA");
        EdgeToEdge.enable(
            this,
            SystemBarStyle.light(barBg, barBg),
            SystemBarStyle.light(barBg, barBg)
        );
        super.onCreate(savedInstanceState);

        if (getSupportActionBar() != null) {
            getSupportActionBar().hide();
        }

        // Apply native system bar + display cutout insets so nothing is ever covered
        // by the status bar, camera notch, or bottom navigation/gesture bar on Android 8+.
        View root = findViewById(android.R.id.content);
        if (root != null) {
            root.setBackgroundColor(barBg);
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }
    }
}
