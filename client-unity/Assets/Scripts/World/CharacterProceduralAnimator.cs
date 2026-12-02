using UnityEngine;

namespace Santa.Client.World
{
    public sealed class CharacterProceduralAnimator : MonoBehaviour
    {
        [SerializeField] private float walkCyclesPerSecond = 1.8f;
        [SerializeField] private float maximumWalkSpeed = 2.8f;
        [SerializeField] private float legSwingDegrees = 26f;
        [SerializeField] private float armSwingDegrees = 20f;

        private CharacterAvatarBuilder avatar;
        private Vector3 previousPosition;
        private float phase;
        private float bodyBaseY;
        private bool initialized;

        public void Configure(CharacterAvatarBuilder builder)
        {
            avatar = builder;
            previousPosition = transform.position;
            bodyBaseY = avatar != null && avatar.BodyPivot != null ? avatar.BodyPivot.localPosition.y : 0f;
            initialized = true;
        }

        private void Update()
        {
            if (!initialized || avatar == null) return;
            var deltaTime = Mathf.Max(0.001f, Time.deltaTime);
            var displacement = transform.position - previousPosition;
            previousPosition = transform.position;
            displacement.y = 0f;
            var speed = displacement.magnitude / deltaTime;
            var movement = Mathf.Clamp01(speed / Mathf.Max(0.1f, maximumWalkSpeed));
            phase += deltaTime * (walkCyclesPerSecond * 2f * Mathf.PI) * Mathf.Lerp(0.35f, 1.35f, movement);

            var swing = Mathf.Sin(phase) * movement;
            SetRotation(avatar.LeftLegPivot, swing * legSwingDegrees, 0f, 0f);
            SetRotation(avatar.RightLegPivot, -swing * legSwingDegrees, 0f, 0f);
            SetRotation(avatar.LeftArmPivot, -swing * armSwingDegrees, 0f, 0f);
            SetRotation(avatar.RightArmPivot, swing * armSwingDegrees, 0f, 0f);

            if (avatar.BodyPivot != null)
            {
                var idleBreath = Mathf.Sin(Time.time * 1.7f) * 0.003f;
                var walkBob = Mathf.Abs(Mathf.Sin(phase * 2f)) * 0.012f * movement;
                var position = avatar.BodyPivot.localPosition;
                position.y = bodyBaseY + idleBreath + walkBob;
                avatar.BodyPivot.localPosition = position;
            }
        }

        private static void SetRotation(Transform bone, float x, float y, float z)
        {
            if (bone != null) bone.localRotation = Quaternion.Euler(x, y, z);
        }
    }
}