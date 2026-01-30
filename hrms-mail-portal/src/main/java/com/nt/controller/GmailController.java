package com.nt.controller;

import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.annotation.RegisteredOAuth2AuthorizedClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import com.nt.service.GmailService;

@CrossOrigin(origins = "http://localhost:3000", allowCredentials = "true")
@RestController
@RequestMapping("/api/mail")
public class GmailController {

    @Autowired
    private GmailService gmailService;

    @GetMapping("/live")
    public Map<String, Object> getMails(
            @RegisteredOAuth2AuthorizedClient("google") OAuth2AuthorizedClient authorizedClient,
            @RequestParam(required = false) String pageToken,
            @RequestParam(name = "q", required = false) String query,
            @RequestParam(defaultValue = "INBOX") String folder) throws Exception { 
        
        String token = authorizedClient.getAccessToken().getTokenValue();
        return gmailService.fetchLatestEmails(token, pageToken, query, folder);
    }

    @PostMapping("/trash/{id}")
    public ResponseEntity<Map<String, String>> trashEmail(
            @RegisteredOAuth2AuthorizedClient("google") OAuth2AuthorizedClient client,
            @PathVariable String id) {
        try {
            String token = client.getAccessToken().getTokenValue();
            gmailService.trashMessage(token, id);
            return ResponseEntity.ok(Map.of("status", "Message moved to trash"));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/archive/{id}")
    public ResponseEntity<Map<String, String>> archiveEmail(
            @RegisteredOAuth2AuthorizedClient("google") OAuth2AuthorizedClient client,
            @PathVariable String id) {
        try {
            String token = client.getAccessToken().getTokenValue();
            gmailService.archiveMessage(token, id);
            return ResponseEntity.ok(Map.of("status", "Archived successfully"));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/unarchive/{id}")
    public ResponseEntity<Map<String, String>> unarchiveEmail(
            @RegisteredOAuth2AuthorizedClient("google") OAuth2AuthorizedClient client,
            @PathVariable String id) {
        try {
            String token = client.getAccessToken().getTokenValue();
            gmailService.moveToInbox(token, id);
            return ResponseEntity.ok(Map.of("status", "Moved back to Inbox"));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    // --- MERGED SEND LOGIC ---
    // This replaces BOTH old send methods to avoid the Ambiguous Mapping error
    @PostMapping("/send")
    public ResponseEntity<Map<String, String>> sendEmail(
            @RegisteredOAuth2AuthorizedClient("google") OAuth2AuthorizedClient authorizedClient,
            @RequestParam("to") String to,
            @RequestParam("subject") String subject,
            @RequestParam("htmlBody") String htmlBody,
            @RequestParam(value = "file", required = false) MultipartFile file) {
        try {
            String token = authorizedClient.getAccessToken().getTokenValue();
            
            // Logic: If there is a file, use the attachment service, else use simple send
            if (file != null && !file.isEmpty()) {
                gmailService.sendEmailWithAttachment(token, to, subject, htmlBody, file);
            } else {
                gmailService.sendSimpleHtmlEmail(token, to, subject, htmlBody);
            }
            
            return ResponseEntity.ok(Map.of("status", "Email sent successfully!"));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }
    @GetMapping("/download/{messageId}/{attachmentId}")
    public ResponseEntity<byte[]> downloadAttachment(
            @RegisteredOAuth2AuthorizedClient("google") OAuth2AuthorizedClient client,
            @PathVariable String messageId,
            @PathVariable String attachmentId,
            @RequestParam String filename) {
        try {
            // 1. Get the OAuth2 token
            String token = client.getAccessToken().getTokenValue();

            // 2. Fetch the file bytes from the service
            byte[] fileData = gmailService.getAttachment(token, messageId, attachmentId);

            // 3. Return the bytes with headers that trigger a browser download
            return ResponseEntity.ok()
                    .header("Content-Disposition", "attachment; filename=\"" + filename + "\"")
                    .header("Content-Type", "application/octet-stream")
                    .body(fileData);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).build();
        }
    }
}