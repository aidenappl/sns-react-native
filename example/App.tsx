// What an app does with sns-react-native. SNS is sns.appleby.cloud; not AWS SNS.
import React, {useEffect, useState} from 'react';
import {Button, Linking, SafeAreaView, Text} from 'react-native';
import SNS from 'sns-react-native';

/** Your backend signs an identity token for the signed-in user (here: a stub). */
async function fetchIdentityToken(externalId: string): Promise<string> {
  const res = await fetch(`https://api.example.com/sns/identity-token?user=${encodeURIComponent(externalId)}`);
  const body = await res.json();
  return body.token;
}

export default function App() {
  const [permission, setPermission] = useState('…');

  useEffect(() => {
    // The AppDelegate already configured SNS (SNSRN.setUp); this is a no-op
    // with the same options, and configures SNS where the AppDelegate didn't.
    SNS.configure({appId: 'sns_test_example', appGroup: 'group.cloud.appleby.sns.example'}).catch(() => {});
    SNS.getPermissionStatus().then(setPermission);
    // Add listeners at startup: the open that launched the app is held for the first one.
    const sub = SNS.addOpenedListener(event => {
      if (event.url) {
        Linking.openURL(event.url);
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaView>
      <Text>Notifications: {permission}</Text>
      <Button title="Allow notifications" onPress={() => SNS.requestPermission().then(setPermission)} />
      <Button title="Sign in as user-1" onPress={() => SNS.login('user-1', fetchIdentityToken)} />
      <Button title="Sign out" onPress={() => SNS.logout()} />
      <Button title="Track a purchase" onPress={() => SNS.trackOutcome('purchase', 9.99)} />
    </SafeAreaView>
  );
}
