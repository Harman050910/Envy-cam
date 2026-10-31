package com.envycam.camera;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/**
 * Serves the app over http://127.0.0.1 (a secure context) instead of file://,
 * because Android System WebView blocks getUserMedia on file:// URLs —
 * that was the "blank camera" bug. Also requests mic permission since the
 * app records audio alongside video.
 */
public class MainActivity extends Activity {
  private WebView web;
  private ServerSocket server;
  private Thread serverThread;
  private byte[] page;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
        || checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      requestPermissions(new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO}, 1);
    }

    try {
      page = readAsset("www/app.html");
    } catch (IOException e) {
      page = "<h1>Envy Camera: app.html missing</h1>".getBytes(StandardCharsets.UTF_8);
    }
    int port = startLocalServer();

    web = new WebView(this);
    WebSettings st = web.getSettings();
    st.setJavaScriptEnabled(true);
    st.setDomStorageEnabled(true);
    st.setMediaPlaybackRequiresUserGesture(false);
    st.setAllowFileAccess(true);
    st.setAllowContentAccess(true);

    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public void onPermissionRequest(final PermissionRequest request) {
        runOnUiThread(() -> request.grant(request.getResources()));
      }
    });
    web.setWebViewClient(new WebViewClient());

    if (savedInstanceState != null) {
      web.restoreState(savedInstanceState);
    } else {
      web.loadUrl("http://127.0.0.1:" + port + "/app.html");
    }
    setContentView(web);
  }

  private byte[] readAsset(String name) throws IOException {
    AssetManager am = getAssets();
    try (InputStream in = am.open(name);
         ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      byte[] buf = new byte[8192];
      int n;
      while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
      return out.toByteArray();
    }
  }

  private int startLocalServer() {
    try {
      server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
    } catch (IOException e) {
      return 8080;
    }
    final byte[] body = page;
    final ServerSocket ss = server;
    serverThread = new Thread(() -> {
      while (!Thread.currentThread().isInterrupted()) {
        try {
          Socket s = ss.accept();
          handle(s, body);
        } catch (IOException e) {
          break;
        }
      }
    });
    serverThread.setDaemon(true);
    serverThread.start();
    return server.getLocalPort();
  }

  private void handle(Socket s, byte[] body) {
    try {
      InputStream in = s.getInputStream();
      // Consume request headers up to the blank line.
      int b, nl = 0;
      while ((b = in.read()) != -1) {
        if (b == '\n') {
          if (++nl >= 2) break;
        } else if (b != '\r') {
          nl = 0;
        }
      }
      String head = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: "
          + body.length + "\r\nConnection: close\r\n\r\n";
      OutputStream out = s.getOutputStream();
      out.write(head.getBytes(StandardCharsets.UTF_8));
      out.write(body);
      out.flush();
    } catch (IOException ignored) {
      // Client went away; nothing to do.
    } finally {
      try {
        s.close();
      } catch (IOException ignored) {
      }
    }
  }

  @Override
  protected void onDestroy() {
    if (web != null) web.destroy();
    try {
      if (server != null) server.close();
    } catch (IOException ignored) {
    }
    if (serverThread != null) serverThread.interrupt();
    super.onDestroy();
  }

  @Override
  protected void onSaveInstanceState(Bundle outState) {
    super.onSaveInstanceState(outState);
    web.saveState(outState);
  }

  @Override
  public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack();
    else super.onBackPressed();
  }
}
