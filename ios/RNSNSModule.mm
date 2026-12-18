// The SNSReactNative TurboModule (New Architecture). It only adapts the
// codegen protocol (RNSNSSpec, from src/NativeSNS.ts) to SNSRNBridge, the
// Swift side over sns-swift. SNS is sns.appleby.cloud; not AWS SNS.

#import <Foundation/Foundation.h>
#import <RNSNSSpec/RNSNSSpec.h>

#if __has_include(<SNSReactNative/SNSReactNative-Swift.h>)
#import <SNSReactNative/SNSReactNative-Swift.h>
#else
#import "SNSReactNative-Swift.h"
#endif

@interface RNSNSModule : NativeSNSSpecBase <NativeSNSSpec>
@end

@implementation RNSNSModule

RCT_EXPORT_MODULE(SNSReactNative)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeSNSSpecJSI>(params);
}

- (void)invalidate
{
  [SNSRNBridge stopEvents];
}

// SNS's refusal reason, when there is one, travels as the error's userInfo
// (`error.userInfo.reason` in JS).
static void (^Rejecter(RCTPromiseRejectBlock reject))(NSString *, NSString *, NSString *_Nullable)
{
  return ^(NSString *code, NSString *message, NSString *_Nullable reason) {
    NSError *error = reason == nil
        ? nil
        : [NSError errorWithDomain:@"cloud.appleby.sns" code:0 userInfo:@{@"reason" : reason}];
    reject(code, message, error);
  };
}

- (NSNumber *)isSupported
{
  return @YES;
}

- (void)configure:(NSString *)appId
                 apiUrl:(NSString *_Nullable)apiUrl
               appGroup:(NSString *_Nullable)appGroup
    keychainAccessGroup:(NSString *_Nullable)keychainAccessGroup
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge configureWithAppId:appId
                           apiURL:apiUrl
                         appGroup:appGroup
              keychainAccessGroup:keychainAccessGroup
                          resolve:resolve
                           reject:Rejecter(reject)];
}

- (void)startEvents
{
  __weak RNSNSModule *weakSelf = self;
  [SNSRNBridge startEvents:^(NSDictionary *event) {
    [weakSelf emitOnNotification:event];
  }];
}

- (void)getPermissionStatus:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge getPermissionStatus:resolve];
}

- (void)requestPermission:(BOOL)provisional
                  resolve:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge requestPermission:provisional resolve:resolve reject:Rejecter(reject)];
}

- (void)identify:(NSString *)identityToken
         resolve:(RCTPromiseResolveBlock)resolve
          reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge identify:identityToken resolve:resolve reject:Rejecter(reject)];
}

- (void)logout:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge logout:resolve reject:Rejecter(reject)];
}

- (void)setOptIn:(BOOL)optedIn resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge setOptIn:optedIn resolve:resolve reject:Rejecter(reject)];
}

- (void)isOptedIn:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge isOptedIn:resolve reject:Rejecter(reject)];
}

- (void)resetBadge:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge resetBadge:resolve reject:Rejecter(reject)];
}

- (void)getToken:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge getToken:resolve];
}

- (void)getInstallId:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge getInstallId:resolve reject:Rejecter(reject)];
}

- (void)trackOutcome:(NSString *)name
               value:(double)value
           messageId:(NSString *)messageId
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge trackOutcome:name value:value messageId:messageId resolve:resolve reject:Rejecter(reject)];
}

- (void)flush:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [SNSRNBridge flush:resolve reject:Rejecter(reject)];
}

@end
