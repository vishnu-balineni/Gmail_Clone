package com.nt.service;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Properties;

import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.services.gmail.Gmail;
import com.google.api.services.gmail.model.ListMessagesResponse;
import com.google.api.services.gmail.model.Message;
import com.google.api.services.gmail.model.MessagePart;
import com.google.api.services.gmail.model.MessagePartHeader;
import com.google.api.services.gmail.model.ModifyMessageRequest;

import jakarta.activation.DataHandler;
import jakarta.mail.Multipart;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeBodyPart;
import jakarta.mail.internet.MimeMessage;
import jakarta.mail.internet.MimeMultipart;
import jakarta.mail.util.ByteArrayDataSource;

@Service
public class GmailService {

    private static final String APPLICATION_NAME = "HRMS-Mail-Portal";

    public Map<String, Object> fetchLatestEmails(String accessToken, String pageToken, String query, String folder) throws Exception {
        Gmail service = new Gmail.Builder(GoogleNetHttpTransport.newTrustedTransport(), GsonFactory.getDefaultInstance(), null)
                .setApplicationName(APPLICATION_NAME)
                .setHttpRequestInitializer(req -> req.getHeaders().setAuthorization("Bearer " + accessToken))
                .build();

        var listRequest = service.users().messages().list("me").setMaxResults(10L);
        
        // --- UPDATED LOGIC FOR ARCHIVED VIEW ---
        if (query != null && !query.isEmpty()) {
            listRequest.setQ(query);
        } else if ("ARCHIVED".equalsIgnoreCase(folder)) {
            // Gmail "Archive" logic: Not in Inbox, Not in Trash, Not a Draft
            listRequest.setQ("-label:INBOX -label:TRASH -label:DRAFT");
        } else {
            // Standard folders like INBOX, SENT, etc.
            listRequest.setLabelIds(List.of(folder));
        }
        // ---------------------------------------

        if (pageToken != null) listRequest.setPageToken(pageToken);

        ListMessagesResponse response = listRequest.execute();
        List<Message> messages = response.getMessages();
        List<Map<String, String>> emailList = new ArrayList<>();

     // Inside GmailService.java -> fetchLatestEmails method

        if (messages != null) {
            emailList = messages.parallelStream().map(msg -> {
                try {
                    Message fullMsg = service.users().messages().get("me", msg.getId())
                            .setFormat("full")
                            .execute();
                    
                    Map<String, String> data = new HashMap<>();
                    data.put("id", fullMsg.getId());
                    data.put("snippet", fullMsg.getSnippet());
                    data.put("body", extractBody(fullMsg));

                    // --- UPDATED: Capture Filename and Attachment ID ---
                    List<String> fileDetails = new ArrayList<>();
                    if (fullMsg.getPayload().getParts() != null) {
                        for (MessagePart part : fullMsg.getPayload().getParts()) {
                            if (part.getFilename() != null && !part.getFilename().isEmpty()) {
                                // IMPORTANT: Store as "filename:attachmentId"
                                fileDetails.add(part.getFilename() + ":" + part.getBody().getAttachmentId());
                            }
                        }
                    }
                    // Join them so React can split by comma then by colon
                    data.put("attachments", String.join(",", fileDetails)); 
                    // ----------------------------------------------------

                    if (fullMsg.getPayload().getHeaders() != null) {
                        for (MessagePartHeader h : fullMsg.getPayload().getHeaders()) {
                            String name = h.getName();
                            String value = h.getValue();
                            if (name.equalsIgnoreCase("Subject")) data.put("subject", value);
                            if (name.equalsIgnoreCase("From")) data.put("from", value);
                            if (name.equalsIgnoreCase("Date")) data.put("date", value);
                            if (name.equalsIgnoreCase("To")) data.put("to", value);
                        }
                    }
                    return data;
                } catch (Exception e) {
                    return null;
                }
            })
            .filter(Objects::nonNull)
            .toList();
        }
        return Map.of("emails", emailList, "nextPageToken", response.getNextPageToken() != null ? response.getNextPageToken() : "");
    }

    public void sendSimpleHtmlEmail(String token, String to, String subject, String htmlContent) throws Exception {
        Gmail service = new Gmail.Builder(GoogleNetHttpTransport.newTrustedTransport(), GsonFactory.getDefaultInstance(), null)
                .setHttpRequestInitializer(req -> req.getHeaders().setAuthorization("Bearer " + token)).build();

        MimeMessage email = new MimeMessage(Session.getDefaultInstance(new Properties()));
        email.setFrom(new InternetAddress("me"));
        email.addRecipient(jakarta.mail.Message.RecipientType.TO, new InternetAddress(to));
        email.setSubject(subject);
        email.setContent(htmlContent, "text/html; charset=utf-8");

        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        email.writeTo(buffer);
        Message message = new Message().setRaw(Base64.getUrlEncoder().encodeToString(buffer.toByteArray()));
        service.users().messages().send("me", message).execute();
    }

    private String extractBody(Message m) {
        try {
            MessagePart p = m.getPayload();
            if (p.getParts() != null) return findHtml(p.getParts());
            return new String(Base64.getUrlDecoder().decode(p.getBody().getData()));
        } catch (Exception e) { return ""; }
    }

    private String findHtml(List<MessagePart> parts) {
        for (MessagePart p : parts) {
            if (p.getMimeType().equals("text/html")) return new String(Base64.getUrlDecoder().decode(p.getBody().getData()));
            if (p.getParts() != null) { String s = findHtml(p.getParts()); if (s != null) return s; }
        }
        return "";
    }

    public void trashMessage(String token, String messageId) throws Exception {
        Gmail service = new Gmail.Builder(GoogleNetHttpTransport.newTrustedTransport(), GsonFactory.getDefaultInstance(), null)
                .setHttpRequestInitializer(req -> req.getHeaders().setAuthorization("Bearer " + token)).build();

        service.users().messages().trash("me", messageId).execute();
    }

    public void archiveMessage(String token, String messageId) throws Exception {
        Gmail service = new Gmail.Builder(
                com.google.api.client.googleapis.javanet.GoogleNetHttpTransport.newTrustedTransport(),
                com.google.api.client.json.gson.GsonFactory.getDefaultInstance(),
                null)
                .setHttpRequestInitializer(req -> req.getHeaders().setAuthorization("Bearer " + token))
                .build();

        // Archiving = Removing the INBOX label
        ModifyMessageRequest mods = new ModifyMessageRequest()
                .setRemoveLabelIds(Collections.singletonList("INBOX"));

        service.users().messages().modify("me", messageId, mods).execute();
    }
    public void moveToInbox(String token, String messageId) throws Exception {
        Gmail service = new Gmail.Builder(
                com.google.api.client.googleapis.javanet.GoogleNetHttpTransport.newTrustedTransport(),
                com.google.api.client.json.gson.GsonFactory.getDefaultInstance(),
                null)
                .setHttpRequestInitializer(req -> req.getHeaders().setAuthorization("Bearer " + token))
                .build();

        // Logic: Add INBOX label, Remove TRASH label if it was there
        ModifyMessageRequest mods = new ModifyMessageRequest()
                .setAddLabelIds(Collections.singletonList("INBOX"))
                .setRemoveLabelIds(Collections.singletonList("TRASH"));

        service.users().messages().modify("me", messageId, mods).execute();
    }
    public void sendEmailWithAttachment(String token, String to, String subject, String bodyText, MultipartFile file) throws Exception {
        // 1. Initialize the Gmail Service with the token
        Gmail service = new Gmail.Builder(
                GoogleNetHttpTransport.newTrustedTransport(), 
                GsonFactory.getDefaultInstance(), 
                null)
                .setHttpRequestInitializer(req -> req.getHeaders().setAuthorization("Bearer " + token))
                .build();

        // 2. Setup the MimeMessage
        Properties props = new Properties();
        Session session = Session.getDefaultInstance(props, null);
        MimeMessage email = new MimeMessage(session);

        email.setFrom(new InternetAddress("me"));
        email.addRecipient(jakarta.mail.Message.RecipientType.TO, new InternetAddress(to));
        email.setSubject(subject);

        // 3. Create the multipart container
        Multipart multipart = new MimeMultipart();

        // 4. Create the HTML body part
        MimeBodyPart mimeBodyPart = new MimeBodyPart();
        mimeBodyPart.setContent(bodyText, "text/html; charset=utf-8");
        multipart.addBodyPart(mimeBodyPart);

        // 5. Add attachment if it exists
        if (file != null && !file.isEmpty()) {
            MimeBodyPart attachmentPart = new MimeBodyPart();
            ByteArrayDataSource dataSource = new ByteArrayDataSource(file.getBytes(), file.getContentType());
            attachmentPart.setDataHandler(new DataHandler(dataSource));
            attachmentPart.setFileName(file.getOriginalFilename());
            multipart.addBodyPart(attachmentPart);
        }

        email.setContent(multipart);

        // 6. Encode to Base64 and Send
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        email.writeTo(buffer);
        String encodedEmail = Base64.getUrlEncoder().encodeToString(buffer.toByteArray());
        
        Message message = new Message();
        message.setRaw(encodedEmail);

        service.users().messages().send("me", message).execute();
    }
    public byte[] getAttachment(String token, String messageId, String attachmentId) throws Exception {
        Gmail service = new Gmail.Builder(
                com.google.api.client.googleapis.javanet.GoogleNetHttpTransport.newTrustedTransport(),
                com.google.api.client.json.gson.GsonFactory.getDefaultInstance(),
                null)
                .setHttpRequestInitializer(req -> req.getHeaders().setAuthorization("Bearer " + token))
                .build();

        // Fetch the attachment body from Google
        com.google.api.services.gmail.model.MessagePartBody attachment = service.users().messages().attachments()
                .get("me", messageId, attachmentId).execute();

        // Decode the Base64 data into actual file bytes
        return Base64.getUrlDecoder().decode(attachment.getData());
    }
}