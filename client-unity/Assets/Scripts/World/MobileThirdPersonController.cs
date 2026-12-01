using UnityEngine;

namespace Santa.Client.World
{
    [RequireComponent(typeof(CharacterController))]
    public sealed class MobileThirdPersonController : MonoBehaviour
    {
        [SerializeField] private float walkSpeedMetersPerSecond = 4.2f;
        [SerializeField] private float gravityMetersPerSecondSquared = 9.81f;
        [SerializeField] private float cameraDistanceMeters = 5f;
        [SerializeField] private float cameraHeightMeters = 2.5f;
        [SerializeField] private float lookAtHeightMeters = 1.3f;
        [SerializeField] private float touchLookSensitivity = 0.12f;
        [SerializeField] private float mouseLookSensitivity = 2.5f;
        [SerializeField] private float joystickRadiusPixels = 90f;
        [SerializeField] private float minPitch = 8f;
        [SerializeField] private float maxPitch = 55f;

        private CharacterController characterController;
        private Transform cameraTransform;
        private float metersToUnityUnits = 0.1f;
        private float yaw;
        private float pitch = 18f;
        private float verticalVelocity;
        private int movementTouchId = -1;
        private int lookTouchId = -1;
        private Vector2 movementTouchOrigin;
        private Vector2 movementInput;
        private Vector2 lastLookTouchPosition;

        private void Awake()
        {
            characterController = GetComponent<CharacterController>();
            yaw = transform.eulerAngles.y;
        }

        public void Configure(Transform camera, float worldScale)
        {
            cameraTransform = camera;
            metersToUnityUnits = Mathf.Max(0.001f, worldScale);
            yaw = transform.eulerAngles.y;
            UpdateCamera();
        }

        private void Update()
        {
            ReadInput();
            MovePlayer();
            UpdateCamera();
        }

        private void ReadInput()
        {
            movementInput = new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical"));
            if (movementInput.sqrMagnitude > 1f) movementInput.Normalize();

            for (var index = 0; index < Input.touchCount; index++)
            {
                var touch = Input.GetTouch(index);
                if (touch.phase == TouchPhase.Began)
                {
                    if (touch.position.x < Screen.width * 0.45f && movementTouchId < 0)
                    {
                        movementTouchId = touch.fingerId;
                        movementTouchOrigin = touch.position;
                        movementInput = Vector2.zero;
                    }
                    else if (touch.position.x > Screen.width * 0.55f && lookTouchId < 0)
                    {
                        lookTouchId = touch.fingerId;
                        lastLookTouchPosition = touch.position;
                    }
                }

                if (touch.fingerId == movementTouchId)
                {
                    if (touch.phase == TouchPhase.Ended || touch.phase == TouchPhase.Canceled)
                    {
                        movementTouchId = -1;
                        movementInput = Vector2.zero;
                    }
                    else movementInput = Vector2.ClampMagnitude((touch.position - movementTouchOrigin) / joystickRadiusPixels, 1f);
                }

                if (touch.fingerId == lookTouchId)
                {
                    if (touch.phase == TouchPhase.Ended || touch.phase == TouchPhase.Canceled) lookTouchId = -1;
                    else
                    {
                        var delta = touch.position - lastLookTouchPosition;
                        yaw += delta.x * touchLookSensitivity;
                        pitch = Mathf.Clamp(pitch - delta.y * touchLookSensitivity, minPitch, maxPitch);
                        lastLookTouchPosition = touch.position;
                    }
                }
            }

            if (!Application.isMobilePlatform && Input.GetMouseButton(1))
            {
                yaw += Input.GetAxis("Mouse X") * mouseLookSensitivity;
                pitch = Mathf.Clamp(pitch - Input.GetAxis("Mouse Y") * mouseLookSensitivity, minPitch, maxPitch);
            }
        }

        private void MovePlayer()
        {
            var deltaTime = Time.deltaTime;
            var yawRotation = Quaternion.Euler(0f, yaw, 0f);
            var direction = yawRotation * new Vector3(movementInput.x, 0f, movementInput.y);
            if (direction.sqrMagnitude > 1f) direction.Normalize();

            if (characterController.isGrounded) verticalVelocity = -1.5f * metersToUnityUnits;
            else verticalVelocity -= gravityMetersPerSecondSquared * metersToUnityUnits * deltaTime;

            var velocity = direction * (walkSpeedMetersPerSecond * metersToUnityUnits) + Vector3.up * verticalVelocity;
            characterController.Move(velocity * deltaTime);
            if (direction.sqrMagnitude > 0.001f) transform.rotation = Quaternion.LookRotation(direction, Vector3.up);
        }

        private void UpdateCamera()
        {
            if (cameraTransform == null) return;
            var target = transform.position + Vector3.up * (lookAtHeightMeters * metersToUnityUnits);
            var rotation = Quaternion.Euler(pitch, yaw, 0f);
            cameraTransform.position = target - rotation * Vector3.forward * (cameraDistanceMeters * metersToUnityUnits);
            cameraTransform.rotation = rotation;
        }
    }
}
